<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use MongoDB\Laravel\Schema\Blueprint;

return new class extends Migration
{
    protected $connection = 'mongodb';

    private function ensurePartialUniqueIndex(string $table, array $keys, string $defaultName, array $partialFilter): void
    {
        if (Schema::connection('mongodb')->hasTable($table)) {
            $collection = DB::connection('mongodb')->getCollection($table);

            foreach ($collection->listIndexes() as $index) {
                $existingFilter = json_decode(json_encode($index['partialFilterExpression'] ?? null), true);
                if ($index->getKey() === $keys && $index->isUnique() && $existingFilter === $partialFilter) {
                    return;
                }
            }
        }

        Schema::connection('mongodb')->table($table, function (Blueprint $blueprint) use ($keys, $defaultName, $partialFilter): void {
            $blueprint->dropIndexIfExists($defaultName);
            $blueprint->unique($keys, $defaultName, null, [
                'partialFilterExpression' => $partialFilter,
            ]);
        });
    }

    public function up(): void
    {
        $this->ensurePartialUniqueIndex(
            'registrations',
            ['user_id' => 1, 'event_id' => 1],
            'user_id_1_event_id_1',
            ['status' => ['$in' => ['pending', 'paid']]]
        );

        $this->ensurePartialUniqueIndex(
            'bib_transfers',
            ['registration_id' => 1],
            'registration_id_1',
            ['status' => 'requested']
        );

        Schema::connection('mongodb')->table('bib_transfers', function (Blueprint $collection): void {
            $collection->index(['registration_id' => 1, 'status' => 1]);
            $collection->index(['from_user_id' => 1, 'created_at' => -1]);
            $collection->index(['to_user_id' => 1, 'created_at' => -1]);
        });
    }

    public function down(): void
    {
        Schema::connection('mongodb')->table('registrations', function (Blueprint $collection): void {
            $collection->dropIndexIfExists('user_id_1_event_id_1');
        });

        Schema::connection('mongodb')->table('bib_transfers', function (Blueprint $collection): void {
            $collection->dropIndexIfExists('registration_id_1');
            $collection->dropIndexIfExists('registration_id_1_status_1');
            $collection->dropIndexIfExists('from_user_id_1_created_at_-1');
            $collection->dropIndexIfExists('to_user_id_1_created_at_-1');
        });
    }
};
