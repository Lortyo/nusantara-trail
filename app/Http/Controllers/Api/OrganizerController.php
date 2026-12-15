<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Concerns\ParticipantHelpers;
use App\Http\Controllers\Controller;
use App\Models\CategoryChange;
use App\Models\Payment;
use App\Models\Profile;
use App\Models\RaceCategory;
use App\Models\RaceEvent;
use App\Models\Registration;
use App\Models\Ticket;
use App\Models\User;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Mail;
use Illuminate\Support\Facades\Validator;
use Illuminate\Support\Str;
use MongoDB\BSON\ObjectId;

class OrganizerController extends Controller
{
    use ParticipantHelpers;

    private function stringParam(Request $request, string $key): ?string
    {
        $v = $request->query($key);

        return is_string($v) && trim($v) !== '' ? trim($v) : null;
    }

    /**
     * Bantu mencocokkan foreign key yang tersimpan sebagai string maupun MongoDB ObjectId.
     */
    private function idVariants(array $ids): array
    {
        $out = [];
        foreach ($ids as $id) {
            $str = (string) $id;
            if ($str === '') {
                continue;
            }
            $out[] = $str;
            if (preg_match('/^[a-f0-9]{24}$/i', $str)) {
                $out[] = new ObjectId($str);
            }
        }

        return $out;
    }

    // GET /organizer/registrations
public function registrations(Request $request)
    {
        $query = Registration::query();

        if ($eventId = $this->stringParam($request, 'event_id')) {
            $query->whereIn('event_id', $this->idVariants([$eventId]));
        }
        if ($categoryId = $this->stringParam($request, 'category_id')) {
            $query->whereIn('category_id', $this->idVariants([$categoryId]));
        }
        if ($status = $this->stringParam($request, 'status')) {
            $query->where('status', $status);
        }
        if ($q = $this->stringParam($request, 'q')) {
            // Cari juga registration_id yang punya bibNumber cocok di koleksi tickets
            $matchedRegIds = Ticket::where('bibNumber', 'like', "%{$q}%")
                ->pluck('registration_id')
                ->map(fn ($id) => (string) $id)
                ->all();

            $query->where(function ($sub) use ($q, $matchedRegIds) {
                $sub->where('fullName', 'like', "%{$q}%")
                    ->orWhere('email', 'like', "%{$q}%")
                    ->orWhere('bibNumber', 'like', "%{$q}%")
                    ->orWhere('registrationCode', 'like', "%{$q}%");

                if (! empty($matchedRegIds)) {
                    $sub->orWhereIn('_id', $this->idVariants($matchedRegIds));
                }
            });
        }

        $limit = min(200, max(1, (int) $request->query('limit', 20)));
        $paginated = $query->orderByDesc('created_at')->paginate($limit);
        $items = collect($paginated->items());

        $catIds = $items->map(fn ($r) => (string) ($r->category_id ?? ''))->filter()->unique()->values()->all();
        $userIds = $items->map(fn ($r) => (string) ($r->user_id ?? ''))->filter()->unique()->values()->all();
        $regIds = $items->map(fn ($r) => (string) $r->getKey())->filter()->unique()->values()->all();

        $categories = RaceCategory::whereIn('_id', $this->idVariants($catIds))
            ->get()
            ->keyBy(fn ($c) => (string) $c->getKey());

        $users = User::whereIn('_id', $this->idVariants($userIds))
            ->get()
            ->keyBy(fn ($u) => (string) $u->getKey());

        $profiles = Profile::whereIn('user_id', $this->idVariants($userIds))
            ->get()
            ->keyBy(fn ($p) => (string) $p->user_id);

        $tickets = Ticket::whereIn('registration_id', $this->idVariants($regIds))
            ->get()
            ->keyBy(fn ($t) => (string) $t->registration_id);

        $payments = Payment::whereIn('registration_id', $this->idVariants($regIds))
            ->orderByDesc('created_at')
            ->get()
            ->groupBy(fn ($pay) => (string) $pay->registration_id)
            ->map->first();

        $allQuals = \App\Models\Qualification::whereIn('user_id', $this->idVariants($userIds))
            ->orderByDesc('created_at')
            ->get();

        $qualsByCat = $allQuals
            ->groupBy(fn ($q) => (string) $q->user_id . ':' . (string) $q->event_id . ':' . (string) $q->category_id)
            ->map->first();

        $qualsByEvent = $allQuals
            ->groupBy(fn ($q) => (string) $q->user_id . ':' . (string) $q->event_id)
            ->map->first();

        $countryMap = ['id' => 'Indonesia', 'my' => 'Malaysia', 'sg' => 'Singapore'];

        $data = $items->map(function ($r) use ($categories, $users, $profiles, $tickets, $payments, $qualsByCat, $qualsByEvent, $countryMap) {
            $id = (string) $r->getKey();
            $eid = (string) ($r->event_id ?? '');
            $cid = (string) ($r->category_id ?? '');
            $uid = (string) ($r->user_id ?? '');

            $cat = $categories->get($cid);
            $user = $users->get($uid);
            $profile = $profiles->get($uid);
            $ticket = $tickets->get($id);
            $payment = $payments->get($id);

            $qual = $qualsByCat->get("{$uid}:{$eid}:{$cid}")
                ?? $qualsByEvent->get("{$uid}:{$eid}");

            $requiresQual = (bool) (
                data_get($cat, 'qualification.required')
                ?? $cat?->qualificationRequired
                ?? $cat?->qualification_required
            );

            $qualStatus = $qual?->status
                ?? $r->qualificationStatus
                ?? ($requiresQual ? 'pending' : 'not_required');

            $natCode = strtolower((string) ($r->nationality ?? $profile?->nationality ?? ''));
            $natLabel = $countryMap[$natCode] ?? ($natCode ? strtoupper($natCode) : null);

            $catLabel = '-';
            if ($cat) {
                $prefix = $cat->distanceKm ? $this->km($cat->distanceKm) . 'K' : '';
                $catLabel = ($prefix && ! str_starts_with($cat->name, $prefix))
                    ? "{$prefix} {$cat->name}"
                    : $cat->name;
            }

            // Ambil emergencyContact (bisa berupa array/object BSON di Registration atau Profile)
            $rawEm = $r->emergencyContact ?? $profile?->emergencyContact ?? [];
            if ($rawEm instanceof \MongoDB\Model\BSONDocument || is_object($rawEm)) {
                $rawEm = (array) $rawEm;
            }

            $em = [
                'name'         => $rawEm['name'] ?? $profile?->emergency_name ?? null,
                'relationship' => $rawEm['relationship'] ?? $rawEm['rel'] ?? $profile?->emergency_relationship ?? null,
                'phone'        => $rawEm['phone'] ?? $profile?->emergency_phone ?? null,
            ];

            $bib = $ticket?->bibNumber ?? $r->bibNumber ?? null;

            $method = $payment?->paymentType
                ?? $payment?->payment_type
                ?? $payment?->paymentMethod
                ?? $payment?->method
                ?? $payment?->channel
                ?? ($payment ? 'Midtrans' : ($r->status === 'paid' ? 'Manual / Offline' : null));

            return [
                'id'                    => $id,
                'registrationCode'      => $r->registrationCode ?? $r->code,
                'bibNumber'             => $bib,
                'bib'                   => $bib,
                'name'                  => $r->fullName ?? $profile?->fullName ?? $user?->name ?? '-',
                'email'                 => $r->email ?? $user?->email ?? '-',
                'phone'                 => $r->phone ?? $profile?->phone ?? null,
                'nat'                   => $natCode ?: 'id',
                'nationality'           => $natLabel,
                'category'              => $catLabel,
                'jerseySize'            => $r->jerseySize ?? $profile?->jerseySize ?? $profile?->jersey_size ?? '-',
                'status'                => $r->status,
                'amount'                => $payment?->amount ?? $r->amount ?? null,
                'rate'                  => $r->rate ?? ($natCode === 'id' || ! $natCode ? 'Local' : 'International'),
                'paymentMethod'         => $method,
                'paidAt'                => $payment?->paidAt ?? $r->paidAt ?? null,
                'kitCollectedAt'        => $ticket?->kitCollectedAt ?? $r->kitCollectedAt ?? null,
                'kitCollectedBy'        => $ticket?->kitCollectedBy ?? $r->kitCollectedBy ?? null,
                'checkedInAt'           => $ticket?->checkedInAt ?? $r->checkedInAt ?? null,
                'qualificationStatus'   => $qualStatus,
                'qualification'         => $qualStatus,
                'qualificationRequired' => $requiresQual,
                'emergencyContact'      => $em,
                'createdAt'             => $r->created_at,
            ];
        });

        return response()->json([
            'data' => $data,
            'meta' => [
                'page'      => $paginated->currentPage(),
                'last_page' => $paginated->lastPage(),
                'total'     => $paginated->total(),
                'limit'     => $paginated->perPage(),
            ],
        ]);
    }

    private function fail(string $message, int $status, array $extra = [])
    {
        return response()->json(array_merge(['success' => false, 'message' => $message], $extra), $status);
    }

    // POST /organizer/checkin/scan
    public function scan(Request $request)
    {
        $validator = Validator::make($request->all(), [
            'qrToken'   => 'required_without:bibNumber|nullable|string|max:100',
            'bibNumber' => 'required_without:qrToken|nullable|string|max:20',
            'event_id'  => 'required_with:bibNumber|nullable|string',
            'mode'      => 'nullable|in:kit,checkin',
        ]);
        if ($validator->fails()) {
            return response()->json([
                'success' => false,
                'message' => 'Validation error',
                'errors'  => $validator->errors(),
            ], 400);
        }

        $d = $validator->validated();
        $isKit = ($d['mode'] ?? 'kit') === 'kit';

        $ticket = ! empty($d['qrToken'])
            ? Ticket::where('qrToken', $d['qrToken'])->first()
            : Ticket::where('event_id', $d['event_id'])->where('bibNumber', $d['bibNumber'])->first();

        if (! $ticket) {
            return $this->fail('QR Code atau nomor BIB tidak valid', 404);
        }
        if (! empty($d['event_id']) && (string) $ticket->event_id !== $d['event_id']) {
            return $this->fail('Peserta terdaftar pada event lain', 404);
        }

        $reg = Registration::find($ticket->registration_id);
        if (! $reg || $reg->status !== 'paid') {
            return $this->fail('Pendaftaran belum lunas', 409);
        }

        $profile = Profile::where('user_id', (string) $reg->user_id)->first();
        $name = optional($profile)->fullName ?? optional(User::find($reg->user_id))->name;

        if (! $isKit && ! $ticket->kitCollectedAt) {
            return $this->fail('Race kit belum diambil. Ambil race kit dulu sebelum check-in', 409);
        }

        [$at, $by] = $isKit ? ['kitCollectedAt', 'kitCollectedBy'] : ['checkedInAt', 'checkedInBy'];
        $staff = $request->user()->name;

        $changed = Ticket::where('_id', $ticket->getKey())->whereNull($at)->update([$at => now(), $by => $staff]);
        $fresh = $ticket->fresh();

        $data = [
            'bibNumber'  => $fresh->bibNumber,
            'name'       => $name,
            'mode'       => $isKit ? 'kit' : 'checkin',
            'recordedAt' => optional($fresh->{$at})->toIso8601String(),
            'recordedBy' => $fresh->{$by},
        ];

        if (! $changed) {
            return $this->fail('QR Code sudah digunakan', 409, ['data' => $data]);
        }

        return response()->json([
            'success' => true,
            'message' => $isKit ? 'Race kit tercatat' : 'Check-in berhasil',
            'data'    => $data,
        ]);
    }

    // GET /organizer/dashboard/summary
    public function dashboardSummary(Request $request)
    {
        $wanted = $this->stringParam($request, 'event_id');

        $event = $wanted
            ? RaceEvent::find($wanted)
            : (RaceEvent::where('status', 'open')->orderBy('eventDate', 'desc')->first()
                ?? RaceEvent::orderBy('eventDate', 'desc')->first());

        if (! $event) {
            return $this->fail('Event tidak ditemukan', 404);
        }

        $eid = (string) $event->getKey();
        $cats = RaceCategory::where('event_id', $eid)->orderBy('distanceKm')->get();
        $regs = Registration::where('event_id', $eid)->whereIn('status', ['pending', 'paid'])->get();

        $paid = $regs->where('status', 'paid');
        $pending = $regs->where('status', 'pending')->filter(fn ($r) => now()->lt($r->expiresAt));

        $paidIds = $paid->map(fn ($r) => (string) $r->getKey())->values()->all();
        $changeIds = CategoryChange::where('event_id', $eid)->where('status', 'completed')->get()
            ->map(fn ($c) => (string) $c->getKey())->values()->all();
        $revenue = (int) Payment::where('status', 'settlement')
            ->where(function ($q) use ($paidIds, $changeIds) {
                $q->whereIn('registration_id', $paidIds)->orWhereIn('change_id', $changeIds);
            })->sum('amount');

        $categories = $cats->map(function ($c) use ($paid, $regs) {
            $id = (string) $c->getKey();

            return [
                'id'             => $id,
                'name'           => $this->km($c->distanceKm) . 'K ' . $c->name,
                'quota'          => (int) $c->quota,
                'registered'     => $regs->where('category_id', $id)->count(),
                'paid'           => $paid->where('category_id', $id)->count(),
                'slotsAvailable' => (int) $c->slotsAvailable,
            ];
        })->values();

        // 5 pendaftar terbaru untuk tabel Recent registrations di Dashboard
        $recentSlice = $regs->sortByDesc('created_at')->take(5)->values();
        $catMap = $cats->keyBy(fn ($c) => (string) $c->getKey());
        $recentUserIds = $recentSlice->pluck('user_id')->map(fn ($id) => (string) $id)->filter()->all();
        $recentRegIds = $recentSlice->map(fn ($r) => (string) $r->getKey())->all();

        $recentUsers = User::whereIn('_id', $this->idVariants($recentUserIds))->get()->keyBy(fn ($u) => (string) $u->getKey());
        $recentProfiles = Profile::whereIn('user_id', $this->idVariants($recentUserIds))->get()->keyBy(fn ($p) => (string) $p->user_id);
        $recentTickets = Ticket::whereIn('registration_id', $this->idVariants($recentRegIds))->get()->keyBy(fn ($t) => (string) $t->registration_id);

        $recentRegistrations = $recentSlice->map(function ($r) use ($catMap, $recentUsers, $recentProfiles, $recentTickets) {
            $rid = (string) $r->getKey();
            $cat = $catMap->get((string) $r->category_id);
            $u = $recentUsers->get((string) $r->user_id);
            $p = $recentProfiles->get((string) $r->user_id);
            $t = $recentTickets->get($rid);

            return [
                'id'         => $rid,
                'name'       => $r->fullName ?? $p?->fullName ?? $u?->name ?? '-',
                'email'      => $r->email ?? $u?->email ?? '-',
                'bib'        => $t?->bibNumber ?? $r->bibNumber ?? null,
                'category'   => $cat ? ($this->km($cat->distanceKm) . 'K ' . $cat->name) : '-',
                'registered' => optional($r->created_at)->diffForHumans() ?? '-',
                'paid'       => $r->status === 'paid',
                'kit'        => (bool) ($t?->kitCollectedAt),
            ];
        })->values();

        $pendingQuals = \App\Models\Qualification::whereIn('event_id', $this->idVariants([$eid]))
            ->where('status', 'pending')
            ->get();
        $oldestQual = $pendingQuals->min('created_at');

        return response()->json([
            'success' => true,
            'message' => 'OK',
            'data'    => [
                'event'               => ['id' => $eid, 'name' => $event->name, 'status' => $event->status],
                'totalRegistrations'  => $paid->count() + $pending->count(),
                'paid'                => $paid->count(),
                'pending'             => $pending->count(),
                'quota'               => (int) $cats->sum('quota'),
                'quotaRemaining'      => (int) $cats->sum('slotsAvailable'),
                'revenue'             => $revenue,
                'kitCollected'        => Ticket::where('event_id', $eid)->whereNotNull('kitCollectedAt')->count(),
                'checkedIn'           => Ticket::where('event_id', $eid)->whereNotNull('checkedInAt')->count(),
                'categories'          => $categories,
                'recentRegistrations' => $recentRegistrations,
                'pendingQualifications'     => $pendingQuals->count(),
                'oldestQualificationDays' => $oldestQual ? (int) floor(\Carbon\Carbon::parse($oldestQual)->diffInDays(now())) : 0,
            ],
        ]);
    }

    // POST /organizer/events/{eventId}/registrations
    public function storeRegistration(Request $request, string $eventId)
    {
        $data = $request->validate([
            'name'        => 'required|string|max:120',
            'email'       => 'required|email',
            'phone'       => 'nullable|string|max:30',
            'nationality' => 'nullable|string|max:5',
            'category_id' => 'required|string',
            'jersey_size' => 'required|in:XS,S,M,L,XL,XXL',
        ]);

        $event = RaceEvent::findOrFail($eventId);
        $category = RaceCategory::findOrFail($data['category_id']);
        $eid = (string) $event->getKey();
        $cid = (string) $category->getKey();

        $user = User::firstOrCreate(
            ['email' => strtolower($data['email'])],
            [
                'name'     => $data['name'],
                'password' => bcrypt(Str::random(16)),
                'role'     => 'participant',
            ]
        );

        // Hitung BIB berikutnya dari koleksi Ticket
        $lastBib = Ticket::where('event_id', $eid)->max('bibNumber');
        $nextBib = $lastBib ? (string) ((int) $lastBib + 1) : '1001';

        $reg = Registration::create([
            'event_id'         => $eid,
            'category_id'      => $cid,
            'user_id'          => (string) $user->getKey(),
            'registrationCode' => 'NTS-' . date('y') . '-' . strtoupper(Str::random(6)),
            'fullName'         => $data['name'],
            'email'            => strtolower($data['email']),
            'phone'            => $data['phone'] ?? null,
            'nationality'      => $data['nationality'] ?? 'id',
            'jerseySize'       => $data['jersey_size'],
            'status'           => 'paid',
            'paidAt'           => now(),
        ]);

        Ticket::create([
            'event_id'        => $eid,
            'category_id'     => $cid,
            'registration_id' => (string) $reg->getKey(),
            'user_id'         => (string) $user->getKey(),
            'bibNumber'       => $nextBib,
            'qrToken'         => 'QR-' . strtoupper(Str::random(12)),
        ]);

        return response()->json([
            'message' => 'Participant added.',
            'data'    => $reg,
        ], 201);
    }

    // PUT /organizer/registrations/{id}
    public function updateRegistration(Request $request, string $id)
    {
        $data = $request->validate([
            'full_name'       => 'required|string|max:120',
            'phone'           => 'nullable|string|max:30',
            'nationality'     => 'nullable|string|max:5',
            'jersey_size'     => 'required|in:XS,S,M,L,XL,XXL',
            'em_name'         => 'nullable|string|max:120',
            'em_relationship' => 'nullable|string|max:60',
            'em_phone'        => 'nullable|string|max:30',
        ]);

        $reg = Registration::findOrFail($id);
        $reg->update([
            'fullName'         => $data['full_name'],
            'phone'            => $data['phone'] ?? null,
            'nationality'      => $data['nationality'] ?? 'id',
            'jerseySize'       => $data['jersey_size'],
            'emergencyContact' => [
                'name'         => $data['em_name'] ?? null,
                'relationship' => $data['em_relationship'] ?? null,
                'phone'        => $data['em_phone'] ?? null,
            ],
        ]);

        return response()->json([
            'message' => 'Participant updated.',
            'data'    => $reg,
        ]);
    }

    // POST /organizer/registrations/{id}/email
    public function emailRegistration(Request $request, string $id)
    {
        $data = $request->validate([
            'subject' => 'required|string|max:200',
            'message' => 'required|string|max:5000',
        ]);

        $reg = Registration::findOrFail($id);
        $to = $reg->email ?? optional(User::find($reg->user_id))->email;

        if (! $to) {
            return response()->json(['message' => 'Participant has no email address.'], 422);
        }

        Mail::raw($data['message'], function ($mail) use ($to, $data) {
            $mail->to($to)->subject($data['subject']);
        });

        return response()->json(['message' => 'Email sent.']);
    }

    // GET /organizer/qualifications
    public function qualifications(Request $request)
    {
        $query = \App\Models\Qualification::query();

        if ($eventId = $this->stringParam($request, 'event_id')) {
            $query->whereIn('event_id', $this->idVariants([$eventId]));
        }
        if ($categoryId = $this->stringParam($request, 'category_id')) {
            $query->whereIn('category_id', $this->idVariants([$categoryId]));
        }

        // Hitung summary counts sebelum filter status & search diterapkan
        $baseItems = (clone $query)->get();
        $counts = [
            'pending'  => $baseItems->where('status', 'pending')->count(),
            'approved' => $baseItems->where('status', 'approved')->count(),
            'rejected' => $baseItems->where('status', 'rejected')->count(),
        ];

        $oldestPending = $baseItems->where('status', 'pending')
            ->filter(fn ($q) => ! empty($q->created_at))
            ->min('created_at');
        $oldestDays = $oldestPending
            ? (int) floor(\Carbon\Carbon::parse($oldestPending)->diffInDays(now()))
            : null;

        if ($status = $this->stringParam($request, 'status')) {
            if ($status !== 'all') {
                $query->where('status', $status);
            }
        }

        if ($q = $this->stringParam($request, 'q')) {
            $query->where(function ($sub) use ($q) {
                $sub->where('raceName', 'like', "%{$q}%")
                    ->orWhere('requestCode', 'like', "%{$q}%")
                    ->orWhere('raceBib', 'like', "%{$q}%");
            });
        }

        $limit = min(200, max(1, (int) $request->query('limit', 20)));
        $paginated = $query->orderByDesc('created_at')->paginate($limit);
        $items = collect($paginated->items());

        $catIds = $items->map(fn ($q) => (string) ($q->category_id ?? ''))->filter()->unique()->values()->all();
        $userIds = $items->map(fn ($q) => (string) ($q->user_id ?? ''))->filter()->unique()->values()->all();

        // Cari registration milik user pada event terkait
        $regs = Registration::whereIn('user_id', $this->idVariants($userIds))->get();
        $regsByUserEvent = $regs
            ->groupBy(fn ($r) => (string) $r->user_id . ':' . (string) $r->event_id)
            ->map->first();

        $regIds = $regs->map(fn ($r) => (string) $r->getKey())->filter()->unique()->values()->all();

        $cats = RaceCategory::whereIn('_id', $this->idVariants($catIds))->get()->keyBy(fn ($c) => (string) $c->getKey());
        $users = User::whereIn('_id', $this->idVariants($userIds))->get()->keyBy(fn ($u) => (string) $u->getKey());
        $profiles = Profile::whereIn('user_id', $this->idVariants($userIds))->get()->keyBy(fn ($p) => (string) $p->user_id);
        $tickets = Ticket::whereIn('registration_id', $this->idVariants($regIds))->get()->keyBy(fn ($t) => (string) $t->registration_id);

        $data = $items->map(function ($item) use ($regsByUserEvent, $cats, $users, $profiles, $tickets) {
            $cid = (string) ($item->category_id ?? '');
            $uid = (string) ($item->user_id ?? '');
            $eid = (string) ($item->event_id ?? '');

            $reg = $regsByUserEvent->get("{$uid}:{$eid}");
            $rid = $reg ? (string) $reg->getKey() : '';

            $cat = $cats->get($cid ?: (string) ($reg?->category_id ?? ''));
            $user = $users->get($uid);
            $profile = $profiles->get($uid);
            $ticket = $rid !== '' ? $tickets->get($rid) : null;

            $catLabel = '-';
            if ($cat) {
                $prefix = $cat->distanceKm ? $this->km($cat->distanceKm) . 'K' : '';
                $catLabel = ($prefix && ! str_starts_with($cat->name, $prefix))
                    ? "{$prefix} {$cat->name}"
                    : $cat->name;
            }

            $proofPath = $item->proofPath ?? null;
            $proofUrl = $proofPath && ! str_starts_with($proofPath, 'http')
                ? asset('storage/' . ltrim($proofPath, '/'))
                : $proofPath;

            return [
                'id'                => (string) $item->getKey(),
                'registrationCode'  => $reg?->registrationCode ?? $item->requestCode ?? '-',
                'bibNumber'         => $ticket?->bibNumber ?? $reg?->bibNumber ?? '-',
                'runnerName'        => $reg?->fullName ?? $profile?->fullName ?? $user?->name ?? '-',
                'category'          => $catLabel,
                'requirement'       => data_get($cat, 'qualification.requirement') ?? $cat?->qualificationRequirement ?? null,
                'cutoffDate'        => data_get($cat, 'qualification.cutoffDate') ?? $cat?->qualificationCutoff ?? null,
                'claimedRace'       => $item->raceName ?? '-',
                'claimedDistance'   => $item->distanceKm ?? '-',
                'claimedRaceDate'   => $item->raceDate ?? null,
                'claimedFinishTime' => $item->finishTime ?? '-',
                'claimedBib'        => $item->raceBib ?? '-',
                'resultUrl'         => $item->resultUrl ?? null,
                'proofUrl'          => $proofUrl,
                'proofName'         => $item->proofName ?? ($proofPath ? basename($proofPath) : null),
                'proofSize'         => null,
                'status'            => $item->status ?? 'pending',
                'note'              => $item->reviewNote ?? null,
                'submittedAt'       => $item->created_at,
            ];
        });

        return response()->json([
            'data' => $data,
            'meta' => [
                'page'       => $paginated->currentPage(),
                'last_page'  => $paginated->lastPage(),
                'total'      => $paginated->total(),
                'limit'      => $paginated->perPage(),
                'counts'     => $counts,
                'oldestDays' => $oldestDays,
            ],
        ]);
    }

    // PATCH /organizer/qualifications/{id}
    public function reviewQualification(Request $request, string $id)
    {
        $data = $request->validate([
            'decision' => 'required|in:approve,reject',
            'note'     => 'nullable|string|max:1000',
        ]);

        if ($data['decision'] === 'reject' && empty(trim((string) ($data['note'] ?? '')))) {
            return response()->json(['message' => 'Review note is required when rejecting.'], 422);
        }

        $qual = \App\Models\Qualification::findOrFail($id);
        $newStatus = $data['decision'] === 'approve' ? 'approved' : 'rejected';
        $noteText = trim((string) ($data['note'] ?? ''));

        $qual->update([
            'status'     => $newStatus,
            'reviewNote' => $noteText !== '' ? $noteText : null,
            'reviewedAt' => now(),
            'reviewedBy' => (string) $request->user()->getKey(),
        ]);

        // Ambil data user, profil, event, dan kategori untuk pengiriman email notifikasi
        $user = User::find($qual->user_id);
        $profile = Profile::whereIn('user_id', $this->idVariants([(string) $qual->user_id]))->first();
        $event = RaceEvent::find($qual->event_id);
        $cat = RaceCategory::find($qual->category_id);

        $to = $user?->email;
        if ($to) {
            $runnerName = $profile?->fullName ?? $user?->name ?? 'Runner';
            $eventName = $event?->name ?? 'Nusantara Trail Series';
            $catLabel = $cat ? ($this->km($cat->distanceKm) . 'K ' . $cat->name) : 'kategori pilihan Anda';

            $subject = $newStatus === 'approved'
                ? "[Nusantara Trail] Kualifikasi Disetujui – {$eventName}"
                : "[Nusantara Trail] Kualifikasi Ditolak – {$eventName}";

            $bodyLines = [
                "Halo {$runnerName},",
                "",
                $newStatus === 'approved'
                    ? "Pengajuan bukti kualifikasi Anda untuk kategori {$catLabel} pada event {$eventName} telah DISETUJUI oleh tim organizer."
                    : "Pengajuan bukti kualifikasi Anda untuk kategori {$catLabel} pada event {$eventName} belum dapat disetujui (DITOLAK).",
            ];

            if ($noteText !== '') {
                $bodyLines[] = "";
                $bodyLines[] = "Catatan Reviewer:";
                $bodyLines[] = $noteText;
            }

            $bodyLines[] = "";
            $bodyLines[] = $newStatus === 'approved'
                ? "Silakan masuk ke portal peserta (Menu Upgrade / Downgrade) untuk melanjutkan proses perubahan kategori dan pembayaran selisih biaya."
                : "Anda dapat mengunggah ulang bukti kualifikasi yang sesuai melalui halaman Upgrade / Downgrade di portal peserta.";
            $bodyLines[] = "";
            $bodyLines[] = "Salam olahraga,";
            $bodyLines[] = "Tim Nusantara Trail Series";

            try {
                Mail::raw(implode("\n", $bodyLines), function ($mail) use ($to, $subject) {
                    $mail->to($to)->subject($subject);
                });
            } catch (\Throwable $e) {
                \Illuminate\Support\Facades\Log::warning('Gagal mengirim email review kualifikasi: ' . $e->getMessage());
            }
        }

        return response()->json([
            'message' => $newStatus === 'approved'
                ? 'Qualification approved & email sent.'
                : 'Qualification rejected & email sent.',
            'data'    => $qual->fresh(),
        ]);
    }
}