<?php

namespace Tests\Feature;

use App\Models\BibTransfer;
use App\Models\Payment;
use App\Models\Profile;
use App\Models\RaceCategory;
use App\Models\RaceEvent;
use App\Models\Registration;
use App\Models\Ticket;
use App\Models\User;
use App\Services\MidtransService;
use Illuminate\Support\Facades\Artisan;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use MongoDB\Driver\Exception\BulkWriteException;
use Tests\TestCase;

class RegistrationQuotaAndIndexTest extends TestCase
{
    private const TEST_DB = 'nusantara_trail_test';

    protected function setUp(): void
    {
        parent::setUp();

        config(['database.connections.mongodb.database' => self::TEST_DB]);
        DB::purge('mongodb');
        DB::connection('mongodb')->getDatabase()->drop();

        Artisan::call('migrate', [
            '--database' => 'mongodb',
            '--path' => 'database/migrations/2026_12_09_000001_add_partial_unique_indexes_to_registrations_and_bib_transfers.php',
            '--force' => true,
        ]);
    }

    protected function tearDown(): void
    {
        DB::connection('mongodb')->getDatabase()->drop();
        DB::purge('mongodb');

        parent::tearDown();
    }

    private function makeUser(string $role = 'user', string $email = 'runner@example.com'): User
    {
        return User::create([
            'name' => 'Runner Test',
            'email' => $email,
            'password' => Hash::make('secret123'),
            'role' => $role,
        ]);
    }

    private function makeProfile(User $user): void
    {
        Profile::create([
            'user_id' => (string) $user->getKey(),
            'fullName' => $user->name,
            'bibName' => 'RUNNER',
            'gender' => 'male',
            'dateOfBirth' => '1995-01-01',
            'nationality' => 'id',
            'phone' => '+628123456789',
            'address' => 'Jl. Merdeka 1',
            'city' => 'Bandung',
            'country' => 'Indonesia',
            'identity_type' => 'KTP',
            'identity_number' => '3201010101950001',
            'emergency_name' => 'Emergency Contact',
            'emergency_phone' => '+628111111111',
            'emergency_relationship' => 'Sibling',
        ]);
    }

    private function makeEventAndCategory(int $quota = 10, int $slots = 10): array
    {
        $event = RaceEvent::create([
            'name' => 'Test Trail 2026',
            'slug' => 'test-trail-2026',
            'status' => 'open',
            'eventDate' => now()->addMonths(2),
            'registrationOpenAt' => now()->subDay(),
            'registrationCloseAt' => now()->addMonth(),
            'transferDeadline' => now()->addMonth(),
            'bibSequence' => 0,
        ]);

        $category = RaceCategory::create([
            'event_id' => (string) $event->getKey(),
            'name' => 'Trail 25K',
            'distanceKm' => 25,
            'elevationGain' => 1200,
            'cutOffHours' => 8,
            'quota' => $quota,
            'slotsAvailable' => $slots,
            'price' => ['local' => 350000, 'foreigner' => 600000],
            'benefits' => ['Jersey'],
            'qualification' => ['required' => false, 'minDistanceKm' => null, 'withinYears' => null],
        ]);

        return [$event, $category];
    }

    private function makeSettlementPayload(Payment $payment): array
    {
        $statusCode = '200';
        $grossAmount = (string) $payment->amount;
        $serverKey = (string) config('services.midtrans.server_key');
        $signature = hash('sha512', $payment->orderId.$statusCode.$grossAmount.$serverKey);

        return [
            'order_id' => $payment->orderId,
            'status_code' => $statusCode,
            'gross_amount' => $grossAmount,
            'transaction_status' => 'settlement',
            'fraud_status' => 'accept',
            'payment_type' => 'bank_transfer',
            'transaction_id' => 'tx-'.uniqid(),
            'signature_key' => $signature,
        ];
    }

    public function test_late_payment_for_expired_or_cancelled_registration_does_not_blow_zero_quota(): void
    {
        $user = $this->makeUser();
        [$event, $category] = $this->makeEventAndCategory(1, 0);

        foreach (['expired', 'cancelled'] as $i => $initialStatus) {
            $u = $i === 0 ? $user : $this->makeUser('user', 'runner2@example.com');
            $reg = Registration::create([
                'user_id' => (string) $u->getKey(),
                'event_id' => (string) $event->getKey(),
                'category_id' => (string) $category->getKey(),
                'registrationCode' => 'NTS-26-EXP'.$i,
                'jerseySize' => 'M',
                'status' => $initialStatus,
                'totalAmount' => 350000,
                'expiresAt' => now()->subMinutes(10),
            ]);

            $payment = Payment::create([
                'registration_id' => (string) $reg->getKey(),
                'user_id' => (string) $u->getKey(),
                'orderId' => 'NTS-ORDER-'.$i,
                'purpose' => 'registration',
                'gateway' => 'midtrans',
                'amount' => 350000,
                'status' => $initialStatus === 'expired' ? 'expire' : 'cancel',
            ]);

            app(MidtransService::class)->apply($this->makeSettlementPayload($payment));

            $this->assertSame($initialStatus, $reg->fresh()->status);
            $this->assertSame(0, $category->fresh()->slotsAvailable);
            $this->assertFalse(Ticket::where('registration_id', (string) $reg->getKey())->exists());
        }
    }

    public function test_late_payment_for_expired_registration_reacquires_slot_when_available(): void
    {
        $user = $this->makeUser();
        [$event, $category] = $this->makeEventAndCategory(5, 2);

        $reg = Registration::create([
            'user_id' => (string) $user->getKey(),
            'event_id' => (string) $event->getKey(),
            'category_id' => (string) $category->getKey(),
            'registrationCode' => 'NTS-26-LATE1',
            'jerseySize' => 'L',
            'status' => 'expired',
            'totalAmount' => 350000,
            'expiresAt' => now()->subMinutes(5),
        ]);

        $payment = Payment::create([
            'registration_id' => (string) $reg->getKey(),
            'user_id' => (string) $user->getKey(),
            'orderId' => 'NTS-LATE-OK',
            'purpose' => 'registration',
            'gateway' => 'midtrans',
            'amount' => 350000,
            'status' => 'expire',
        ]);

        app(MidtransService::class)->apply($this->makeSettlementPayload($payment));

        $this->assertSame('paid', $reg->fresh()->status);
        $this->assertSame(1, $category->fresh()->slotsAvailable);
        $this->assertTrue(Ticket::where('registration_id', (string) $reg->getKey())->exists());
    }

    public function test_late_payment_does_not_reclaim_if_user_already_has_active_registration(): void
    {
        $user = $this->makeUser();
        [$event, $category] = $this->makeEventAndCategory(5, 3);

        $expiredReg = Registration::create([
            'user_id' => (string) $user->getKey(),
            'event_id' => (string) $event->getKey(),
            'category_id' => (string) $category->getKey(),
            'registrationCode' => 'NTS-26-OLD1',
            'jerseySize' => 'M',
            'status' => 'expired',
            'totalAmount' => 350000,
            'expiresAt' => now()->subHour(),
        ]);

        Registration::create([
            'user_id' => (string) $user->getKey(),
            'event_id' => (string) $event->getKey(),
            'category_id' => (string) $category->getKey(),
            'registrationCode' => 'NTS-26-NEW1',
            'jerseySize' => 'M',
            'status' => 'paid',
            'totalAmount' => 350000,
            'expiresAt' => now()->addMinutes(15),
        ]);

        $payment = Payment::create([
            'registration_id' => (string) $expiredReg->getKey(),
            'user_id' => (string) $user->getKey(),
            'orderId' => 'NTS-LATE-DUP',
            'purpose' => 'registration',
            'gateway' => 'midtrans',
            'amount' => 350000,
            'status' => 'expire',
        ]);

        app(MidtransService::class)->apply($this->makeSettlementPayload($payment));

        $this->assertSame('expired', $expiredReg->fresh()->status);
        $this->assertSame(3, $category->fresh()->slotsAvailable);
        $this->assertFalse(Ticket::where('registration_id', (string) $expiredReg->getKey())->exists());
    }

    public function test_partial_unique_indexes_prevent_duplicate_active_registrations_and_requested_transfers(): void
    {
        $user = $this->makeUser('user', 'a@example.com');
        $other = $this->makeUser('user', 'b@example.com');
        $this->makeProfile($user);
        $this->makeProfile($other);
        [$event, $category] = $this->makeEventAndCategory(10, 10);

        // Expired registration does not block a new pending registration
        Registration::create([
            'user_id' => (string) $user->getKey(),
            'event_id' => (string) $event->getKey(),
            'category_id' => (string) $category->getKey(),
            'registrationCode' => 'NTS-26-EXP',
            'jerseySize' => 'S',
            'status' => 'expired',
            'totalAmount' => 350000,
            'expiresAt' => now()->subMinute(),
        ]);

        $active = Registration::create([
            'user_id' => (string) $user->getKey(),
            'event_id' => (string) $event->getKey(),
            'category_id' => (string) $category->getKey(),
            'registrationCode' => 'NTS-26-ACT1',
            'jerseySize' => 'M',
            'status' => 'pending',
            'totalAmount' => 350000,
            'expiresAt' => now()->addMinutes(15),
        ]);

        $duplicateThrown = false;
        try {
            Registration::create([
                'user_id' => (string) $user->getKey(),
                'event_id' => (string) $event->getKey(),
                'category_id' => (string) $category->getKey(),
                'registrationCode' => 'NTS-26-ACT2',
                'jerseySize' => 'L',
                'status' => 'pending',
                'totalAmount' => 350000,
                'expiresAt' => now()->addMinutes(15),
            ]);
        } catch (BulkWriteException $e) {
            $duplicateThrown = str_contains($e->getMessage(), 'E11000');
        }
        $this->assertTrue($duplicateThrown, 'Expected E11000 on duplicate active registration');

        // Transfer partial unique index allows only one requested transfer per registration
        $rejected = BibTransfer::create([
            'registration_id' => (string) $active->getKey(),
            'from_user_id' => (string) $user->getKey(),
            'to_user_id' => (string) $other->getKey(),
            'status' => 'rejected',
        ]);
        $this->assertNotNull($rejected->getKey());

        BibTransfer::create([
            'registration_id' => (string) $active->getKey(),
            'from_user_id' => (string) $user->getKey(),
            'to_user_id' => (string) $other->getKey(),
            'status' => 'requested',
        ]);

        $dupTransferThrown = false;
        try {
            BibTransfer::create([
                'registration_id' => (string) $active->getKey(),
                'from_user_id' => (string) $user->getKey(),
                'to_user_id' => (string) $other->getKey(),
                'status' => 'requested',
            ]);
        } catch (BulkWriteException $e) {
            $dupTransferThrown = str_contains($e->getMessage(), 'E11000');
        }
        $this->assertTrue($dupTransferThrown, 'Expected E11000 on duplicate requested transfer');
    }

    public function test_category_quota_update_preserves_concurrent_slot_reservations(): void
    {
        $admin = $this->makeUser('admin', 'admin@example.com');
        [$event, $category] = $this->makeEventAndCategory(10, 5);

        // Stale copy read before a concurrent registration took 1 slot
        $staleCategory = RaceCategory::find((string) $category->getKey());

        RaceCategory::where('_id', $category->getKey())
            ->where('slotsAvailable', '>', 0)
            ->decrement('slotsAvailable');

        $result = $staleCategory->updateWithQuota(['quota' => 15]);

        $this->assertTrue($result['ok']);
        $this->assertSame(15, $result['category']->quota);
        // 5 slots -> 4 after concurrent registration -> +5 quota delta = 9 (NOT 10!)
        $this->assertSame(9, $result['category']->slotsAvailable);

        // Shrinking quota when a concurrent registration reduces slotsAvailable below needed fails cleanly
        $staleBeforeShrink = RaceCategory::find((string) $category->getKey());
        RaceCategory::where('_id', $category->getKey())
            ->where('slotsAvailable', '>', 0)
            ->decrement('slotsAvailable'); // slotsAvailable now 8 (7 taken)

        $shrinkFail = $staleBeforeShrink->updateWithQuota(['quota' => 6]);
        $this->assertFalse($shrinkFail['ok']);
        $this->assertSame(7, $shrinkFail['taken']);
        $this->assertSame(15, $category->fresh()->quota);
        $this->assertSame(8, $category->fresh()->slotsAvailable);

        // API endpoint also updates quota atomically and rejects too-small quota
        $token = auth('api')->login($admin);
        $this->withHeader('Authorization', 'Bearer '.$token)
            ->putJson('/api/v1/categories/'.$category->getKey(), ['quota' => 20])
            ->assertOk()
            ->assertJsonPath('data.quota', 20)
            ->assertJsonPath('data.slotsAvailable', 13);

        $this->withHeader('Authorization', 'Bearer '.$token)
            ->putJson('/api/v1/categories/'.$category->getKey(), ['quota' => 5])
            ->assertStatus(409);
    }
}
