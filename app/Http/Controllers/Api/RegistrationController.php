<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Concerns\ParticipantHelpers;
use App\Http\Controllers\Controller;
use App\Models\Payment;
use App\Models\Profile;
use App\Models\Qualification;
use App\Models\RaceCategory;
use App\Models\RaceEvent;
use App\Models\Registration;
use App\Models\Ticket;
use App\Services\MidtransService;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Validator;
use Illuminate\Support\Str;
use BaconQrCode\Renderer\Image\SvgImageBackEnd;
use BaconQrCode\Renderer\ImageRenderer;
use BaconQrCode\Renderer\RendererStyle\RendererStyle;
use BaconQrCode\Writer;
use App\Models\CategoryChange;

class RegistrationController extends Controller
{
    use ParticipantHelpers;

    private const HOLD_MINUTES = 15;
    private const ADMIN_FEE = 0;

    public const REQUIRED_PROFILE_FIELDS = [
        'fullName', 'bibName', 'gender', 'dateOfBirth', 'nationality', 'phone',
        'address', 'city', 'country', 'identity_type', 'identity_number',
        'emergency_name', 'emergency_phone', 'emergency_relationship',
    ];

    public function __construct(private MidtransService $midtrans) {}

    private function fail(string $message, int $status)
    {
        return response()->json(['success' => false, 'message' => $message], $status);
    }

    private function profileComplete(?Profile $profile): bool
    {
        if (! $profile) {
            return false;
        }
        foreach (self::REQUIRED_PROFILE_FIELDS as $field) {
            if (blank($profile->{$field})) {
                return false;
            }
        }

        return true;
    }

    // POST /registrations  (war slot)
    public function store(Request $request)
    {
        $validator = Validator::make($request->all(), [
            'event_id' => 'required|string',
            'category_id' => 'required|string',
            'jerseySize' => 'required|in:XS,S,M,L,XL,XXL',
        ]);
        if ($validator->fails()) {
            return response()->json([
                'success' => false,
                'message' => 'Validation error',
                'errors' => $validator->errors(),
            ], 400);
        }

        $data = $validator->validated();
        $uid = (string) $request->user()->getKey();

        $event = RaceEvent::find($data['event_id']);
        if (! $event) {
            return $this->fail('Event tidak ditemukan', 404);
        }
        $category = RaceCategory::where('_id', $data['category_id'])->where('event_id', $data['event_id'])->first();
        if (! $category) {
            return $this->fail('Kategori tidak ditemukan', 404);
        }

        $open = $event->status === 'open'
            && $event->registrationOpenAt && now()->gte($event->registrationOpenAt)
            && $event->registrationCloseAt && now()->lte($event->registrationCloseAt);
        if (! $open) {
            return $this->fail('Pendaftaran belum dibuka atau sudah ditutup', 409);
        }

        if (! $this->profileComplete(Profile::where('user_id', $uid)->first())) {
            return $this->fail('Lengkapi profil sebelum mendaftar', 400);
        }

        $already = Registration::where('user_id', $uid)->where('event_id', $data['event_id'])
            ->whereIn('status', ['pending', 'paid'])->exists();
        if ($already) {
            return $this->fail('Anda sudah terdaftar pada event ini', 409);
        }

        if (data_get($category, 'qualification.required')) {
            $approved = Qualification::where('user_id', $uid)
                ->where('category_id', (string) $category->getKey())
                ->where('status', 'approved')->exists();
            if (! $approved) {
                return $this->fail('Kategori ini membutuhkan kualifikasi yang sudah disetujui', 403);
            }
        }

        // Pengurangan kuota atomik: hanya berhasil jika slotsAvailable masih > 0
        $took = RaceCategory::where('_id', $category->getKey())->where('slotsAvailable', '>', 0)->decrement('slotsAvailable');
        if (! $took) {
            return $this->fail('Kuota habis', 409);
        }

        try {
            $reg = Registration::create([
                'user_id' => $uid,
                'event_id' => $data['event_id'],
                'category_id' => (string) $category->getKey(),
                'registrationCode' => 'NTS-' . now()->format('y') . '-' . strtoupper(Str::random(6)),
                'jerseySize' => $data['jerseySize'],
                'status' => 'pending',
                'totalAmount' => $this->priceFor($category, $this->isLocal($uid)),
                'expiresAt' => now()->addMinutes(self::HOLD_MINUTES),
            ]);
        } catch (\Throwable $e) {
            RaceCategory::where('_id', $category->getKey())->increment('slotsAvailable');

            // Indeks unik (user_id, event_id) menolak pendaftaran ganda yang bersamaan
            if (str_contains($e->getMessage(), 'E11000')) {
                return $this->fail('Anda sudah terdaftar pada event ini', 409);
            }
            throw $e;
        }

        return response()->json([
            'success' => true,
            'message' => 'Slot berhasil direservasi',
            'data' => [
                'id' => (string) $reg->getKey(),
                'registrationCode' => $reg->registrationCode,
                'status' => $reg->status,
                'totalAmount' => (int) $reg->totalAmount,
                'expiresAt' => $reg->expiresAt->toIso8601String(),
            ],
        ], 201);
    }
    // GET /registrations/my
    public function my(Request $request)
    {
        $uid = (string) $request->user()->getKey();
        $regs = Registration::where('user_id', $uid)->orderBy('created_at', 'desc')->get();
        $regIds = $regs->map(fn ($r) => (string) $r->getKey())->all();

        $events = RaceEvent::whereIn('_id', $regs->pluck('event_id')->unique()->all())->get()
            ->keyBy(fn ($e) => (string) $e->getKey());
        $cats = RaceCategory::whereIn('_id', $regs->pluck('category_id')->unique()->all())->get()
            ->keyBy(fn ($c) => (string) $c->getKey());
        $tickets = Ticket::whereIn('registration_id', $regIds)->get()
            ->keyBy(fn ($t) => (string) $t->registration_id);
        $payments = Payment::whereIn('registration_id', $regIds)
            ->where('status', 'settlement')
            ->orderByDesc('created_at')
            ->get()
            ->groupBy(fn ($p) => (string) $p->registration_id)
            ->map->first();
        $allQuals = Qualification::where('user_id', $uid)->get();
        $quals = $allQuals->groupBy(fn ($q) => (string) $q->category_id)->map->first();
        $qualsByEvent = $allQuals->groupBy(fn ($q) => (string) $q->event_id);
        

        $data = $regs->map(function ($r) use ($events, $cats, $tickets, $payments, $quals, $qualsByEvent) {
            $id = (string) $r->getKey();
            $eid = (string) $r->event_id;
            $cat = $cats[(string) $r->category_id] ?? null;
            $ticket = $tickets[$id] ?? null;
            $payment = $payments[$id] ?? null;
            $method = $payment?->paymentType
                ?? $payment?->payment_type
                ?? $payment?->paymentMethod
                ?? $payment?->method
                ?? $payment?->channel
                ?? $r->paymentMethod
                ?? ($payment ? 'Midtrans' : ($r->status === 'paid' ? 'Manual / Offline' : null));
            $qual = $quals[(string) $r->category_id] ?? null;
            $catLabel = null;
            if ($cat) {
                $prefix = $this->km($cat->distanceKm) . 'K';
                $catLabel = str_starts_with($cat->name, $prefix) ? $cat->name : "{$prefix} {$cat->name}";
            }

            $needsQual = (bool) data_get($cat, 'qualification.required');
            $qualified = $needsQual
                ? ($qual?->status === 'approved')
                : in_array($r->status, ['paid', 'completed'], true);

            $eventQualMap = ($qualsByEvent[$eid] ?? collect())
                ->mapWithKeys(fn ($q) => [(string) $q->category_id => [
                    'status' => $q->status,
                    'note'   => $q->reviewNote,
                ]]);

            return [
                'id'               => $id,
                'registrationCode' => $r->registrationCode,
                'status'           => $r->status,
                'process'          => 'REGISTER',
                'event'            => optional($events[$eid] ?? null)->name,
                'event_id'         => $eid,
                'category'         => $catLabel,
                'jerseySize'       => $r->jerseySize,
                'totalAmount'      => (int) $r->totalAmount,
                'expiresAt'        => optional($r->expiresAt)->toIso8601String(),
                'bibNumber'        => $ticket?->bibNumber,
                'qualified'        => $qualified,
                'qualifications'   => $eventQualMap,
                'kitCollected'     => (bool) $ticket?->kitCollectedAt,
                'kitCollectedAt'   => optional($ticket?->kitCollectedAt)->toIso8601String(),
                'checkedIn'        => (bool) $ticket?->checkedInAt,
                'checkedInAt'      => optional($ticket?->checkedInAt)->toIso8601String(),
                'invoiceNumber'    => $payment?->orderId ?? $payment?->order_id ?? null,
                'paymentMethod'    => $method,
                'paidAt'           => optional($payment?->paidAt ?? $r->paidAt ?? $payment?->updated_at)->toIso8601String(),
                'qrCode'           => $ticket?->qrToken ? $this->qrDataUri($ticket->qrToken) : null,
            ];
        })->values();

        return response()->json(['success' => true, 'message' => 'OK', 'data' => $data]);
    }
    // GET /registrations/{id}  (pemilik atau admin)
    public function show(Request $request, string $id)
    {
        $reg = Registration::find($id);
        if (! $reg) {
            return $this->fail('Pendaftaran tidak ditemukan', 404);
        }

        $isOwner = (string) $reg->user_id === (string) $request->user()->getKey();
        if (! $isOwner && $request->user()->role !== 'admin') {
            return $this->fail('Forbidden', 403);
        }

        $rid = (string) $reg->getKey();
        $cat = RaceCategory::find($reg->category_id);
        $ticket = Ticket::where('registration_id', $rid)->first();
        $payment = Payment::where('registration_id', $rid)
            ->where('status', 'settlement')
            ->latest()
            ->first();
        $method = $payment?->paymentType
            ?? $payment?->payment_type
            ?? $payment?->paymentMethod
            ?? $payment?->method
            ?? $payment?->channel
            ?? $r->paymentMethod
            ?? ($payment ? 'Midtrans' : ($rid->status === 'paid' ? 'Manual / Offline' : null));
        $qual = Qualification::where('user_id', (string) $reg->user_id)
            ->where('category_id', (string) $reg->category_id)
            ->first();

        $needsQual = (bool) data_get($cat, 'qualification.required');
        $qualified = $needsQual
            ? ($qual?->status === 'approved')
            : in_array($reg->status, ['paid', 'completed'], true);

        $catLabel = $cat ? $this->km($cat->distanceKm) . 'K ' . $cat->name : 'Race Registration';

        return response()->json([
            'success' => true,
            'message' => 'OK',
            'data' => [
                'id'               => $rid,
                'registrationCode' => $reg->registrationCode,
                'jerseySize'       => $reg->jerseySize,
                'status'           => $reg->status,
                'process'          => 'REGISTER',
                'totalAmount'      => (int) $reg->totalAmount,
                'expiresAt'        => optional($reg->expiresAt)->toIso8601String(),
                'event'            => optional(RaceEvent::find($reg->event_id))->name,
                'category'         => $catLabel,
                'bibNumber'        => $ticket?->bibNumber,
                'qualified'        => $qualified,
                'kitCollected'     => (bool) $ticket?->kitCollectedAt,
                'kitCollectedAt'   => optional($ticket?->kitCollectedAt)->toIso8601String(),
                'checkedIn'        => (bool) $ticket?->checkedInAt,
                'checkedInAt'      => optional($ticket?->checkedInAt)->toIso8601String(),
                'invoiceNumber'    => $payment?->orderId ?? $payment?->order_id ?? null,
                'paymentMethod'    => $method,
                'paidAt'           => optional($payment?->paidAt ?? $reg->paidAt ?? $payment?->updated_at)->toIso8601String(),
                'items'            => [
                    [
                        'name'   => "{$catLabel} (Jersey {$reg->jerseySize})",
                        'amount' => (int) $reg->totalAmount,
                    ],
                ],
            ],
        ]);
    }

    // DELETE /registrations/{id}  (batalkan reservasi yang belum dibayar)
    public function destroy(Request $request, string $id)
    {
        $reg = Registration::where('_id', $id)->where('user_id', (string) $request->user()->getKey())->first();
        if (! $reg) {
            return $this->fail('Pendaftaran tidak ditemukan', 404);
        }
        if ($reg->status !== 'pending') {
            return $this->fail('Hanya reservasi yang belum dibayar yang dapat dibatalkan', 409);
        }

        $this->midtrans->releaseRegistration($reg, 'cancelled');
        Payment::where('registration_id', (string) $reg->getKey())->where('status', 'pending')->update(['status' => 'cancel']);

        return response()->json(['success' => true, 'message' => 'Reservasi dibatalkan, slot dikembalikan']);
    }

    private function qrDataUri(string $payload): string
    {
        $writer = new Writer(new ImageRenderer(new RendererStyle(320, 1), new SvgImageBackEnd()));

        return 'data:image/svg+xml;base64,' . base64_encode($writer->writeString($payload));
    }

    // GET /registrations/{id}/credential  (hanya pemilik, hanya status paid)
    public function credential(Request $request, string $id)
    {
        $reg = Registration::find($id);
        if (! $reg) {
            return $this->fail('Pendaftaran tidak ditemukan', 404);
        }
        if ((string) $reg->user_id !== (string) $request->user()->getKey()) {
            return $this->fail('Forbidden', 403);
        }
        if ($reg->status !== 'paid') {
            return $this->fail('Pembayaran belum lunas', 403);
        }

        $ticket = Ticket::where('registration_id', (string) $reg->getKey())->first();
        if (! $ticket) {
            return $this->fail('Tiket belum tersedia', 404);
        }

        $profile = Profile::where('user_id', (string) $reg->user_id)->first();
        $cat = RaceCategory::find($reg->category_id);

        return response()->json([
            'success' => true,
            'message' => 'OK',
            'data' => [
                'bibNumber' => $ticket->bibNumber,
                'bibName' => optional($profile)->bibName,
                'name' => optional($profile)->fullName,
                'event' => optional(RaceEvent::find($reg->event_id))->name,
                'category' => $cat ? $this->km($cat->distanceKm) . 'K ' . $cat->name : null,
                'qrToken' => $ticket->qrToken,
                'qrImage' => $this->qrDataUri($ticket->qrToken),
                'kitCollectedAt' => optional($ticket->kitCollectedAt)->toIso8601String(),
                'checkedInAt' => optional($ticket->checkedInAt)->toIso8601String(),
                'issuedAt' => optional($ticket->issuedAt)->toIso8601String(),
            ],
        ]);
    }

    // POST /registrations/{id}/change-category
    public function changeCategory(Request $request, string $id)
    {
        $validator = Validator::make($request->all(), [
            'new_category_id' => 'required|string',
        ]);
        if ($validator->fails()) {
            return response()->json([
                'success' => false,
                'message' => 'Validation error',
                'errors'  => $validator->errors(),
            ], 400);
        }

        $uid = (string) $request->user()->getKey();
        $reg = Registration::where('_id', $id)->where('user_id', $uid)->first();
        if (! $reg) {
            return $this->fail('Pendaftaran tidak ditemukan', 404);
        }
        if ($reg->status !== 'paid') {
            return $this->fail('Hanya pendaftaran yang sudah lunas yang dapat pindah kategori', 409);
        }

        $event = RaceEvent::find($reg->event_id);
        $current = RaceCategory::find($reg->category_id);
        $to = RaceCategory::where('_id', $request->input('new_category_id'))
            ->where('event_id', (string) $reg->event_id)->first();
        if (! $to) {
            return $this->fail('Kategori tujuan tidak ditemukan pada event ini', 404);
        }
        if ((string) $to->getKey() === (string) $current->getKey()) {
            return $this->fail('Pilih kategori yang berbeda', 400);
        }

        $deadline = $event->categoryChangeDeadline ?? $event->registrationCloseAt;
        if (! $deadline || now()->gte($deadline)) {
            return $this->fail('Perubahan kategori sudah ditutup untuk event ini', 409);
        }

        $hasPending = CategoryChange::where('registration_id', (string) $reg->getKey())
            ->where('status', 'pending_payment')->where('expiresAt', '>', now())->exists();
        if ($hasPending) {
            return $this->fail('Anda masih punya perubahan kategori yang menunggu pembayaran', 409);
        }

        if (data_get($to, 'qualification.required')) {
            $alreadyApproved = Qualification::where('user_id', $uid)
                ->where('category_id', (string) $to->getKey())
                ->where('status', 'approved')
                ->exists();

            if (! $alreadyApproved) {
                return $this->fail('Kategori tujuan membutuhkan kualifikasi yang sudah disetujui admin', 403);
            }
        }

        $newPrice = $this->priceFor($to, $this->isLocal($uid));
        $diff = $newPrice - (int) $reg->totalAmount;
        $total = max($diff, 0) + self::ADMIN_FEE;

        $took = RaceCategory::where('_id', $to->getKey())->where('slotsAvailable', '>', 0)->decrement('slotsAvailable');
        if (! $took) {
            return $this->fail('Kuota kategori tujuan habis', 409);
        }

        $change = CategoryChange::create([
            'registration_id'  => (string) $reg->getKey(),
            'user_id'          => $uid,
            'event_id'         => (string) $reg->event_id,
            'from_category_id' => (string) $current->getKey(),
            'to_category_id'   => (string) $to->getKey(),
            'newPrice'         => $newPrice,
            'priceDifference'  => $diff,
            'adminFee'         => self::ADMIN_FEE,
            'total'            => $total,
            'status'           => $total > 0 ? 'pending_payment' : 'completed',
            'expiresAt'        => now()->addMinutes(self::HOLD_MINUTES),
        ]);

        if ($total > 0) {
            return response()->json([
                'success' => false,
                'message' => 'Ada selisih biaya yang harus dibayar',
                'errors'  => ['difference' => $total],
                'data'    => [
                    'change_id' => (string) $change->getKey(),
                    'total'     => $total,
                    'expiresAt' => $change->expiresAt->toIso8601String(),
                ],
            ], 402);
        }

        RaceCategory::where('_id', $current->getKey())->increment('slotsAvailable');
        $reg->update(['category_id' => (string) $to->getKey(), 'totalAmount' => $newPrice]);

        return response()->json([
            'success' => true,
            'message' => 'Kategori diubah',
            'data'    => [
                'id'          => (string) $reg->getKey(),
                'category'    => $this->km($to->distanceKm) . 'K ' . $to->name,
                'totalAmount' => $newPrice,
            ],
        ]);
    }

   // POST /registrations/{id}/qualification
    public function submitQualification(Request $request, string $id)
    {
        $validator = Validator::make($request->all(), [
            'category_id' => 'required|string',
            'proof_image' => 'required|file|mimes:jpg,jpeg,png,webp|max:5120',
            'result_url'  => 'required|url|max:500',
        ]);
        if ($validator->fails()) {
            return response()->json([
                'success' => false,
                'message' => $validator->errors()->first(),
                'errors'  => $validator->errors(),
            ], 422);
        }

        $uid = (string) $request->user()->getKey();
        $reg = Registration::where('_id', $id)->where('user_id', $uid)->first();
        if (! $reg) {
            return $this->fail('Pendaftaran tidak ditemukan', 404);
        }

        $cat = RaceCategory::find($request->input('category_id'));
        if (! $cat) {
            return $this->fail('Kategori tidak ditemukan', 404);
        }

        $path = $request->file('proof_image')->store('qualifications', 'public');

        $qual = Qualification::where('user_id', $uid)
            ->where('category_id', (string) $cat->getKey())
            ->first();

        $payload = [
            'user_id'     => $uid,
            'event_id'    => (string) $reg->event_id,
            'category_id' => (string) $cat->getKey(),
            'requestCode' => $qual?->requestCode ?? ('QUAL-' . now()->format('y') . '-' . strtoupper(Str::random(6))),
            'raceName'    => 'Upgrade Proof (' . $this->km($cat->distanceKm) . 'K ' . $cat->name . ')',
            'resultUrl'   => $request->input('result_url'),
            'proofPath'   => $path,
            'proofName'   => $request->file('proof_image')->getClientOriginalName(),
            'status'      => 'pending',
            'reviewNote'  => null,
        ];

        if ($qual) {
            $qual->update($payload);
        } else {
            $qual = Qualification::create($payload);
        }

        return response()->json([
            'success' => true,
            'message' => 'Bukti kualifikasi berhasil dikirim dan menunggu verifikasi admin.',
            'data'    => [
                'id'          => (string) $qual->getKey(),
                'category_id' => (string) $cat->getKey(),
                'status'      => $qual->status,
            ],
        ]);
    }
}