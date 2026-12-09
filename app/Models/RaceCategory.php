<?php

namespace App\Models;

use MongoDB\BSON\ObjectId;
use MongoDB\BSON\UTCDateTime;
use MongoDB\Laravel\Eloquent\Model;
use MongoDB\Operation\FindOneAndUpdate;

class RaceCategory extends Model
{
    protected $connection = 'mongodb';

    protected $fillable = [
        'event_id', 'name', 'distanceKm', 'elevationGain', 'cutOffHours',
        'quota', 'slotsAvailable', 'price', 'benefits', 'qualification',
    ];

    protected $casts = [
        'distanceKm' => 'float',
        'elevationGain' => 'float',
        'cutOffHours' => 'float',
        'quota' => 'integer',
        'slotsAvailable' => 'integer',
        'price' => 'array',
        'benefits' => 'array',
        'qualification' => 'array',
    ];

    /**
     * Atomically update category attributes and shift slotsAvailable by the quota delta
     * so concurrent slot reservations are preserved.
     *
     * @param  array<string, mixed>  $data
     * @return array{ok: bool, taken: int, category: ?self}
     */
    public function updateWithQuota(array $data): array
    {
        unset($data['slotsAvailable']);
        $newQuota = (int) $data['quota'];
        $id = (string) $this->getKey();
        $mongoId = strlen($id) === 24 && ctype_xdigit($id) ? new ObjectId($id) : $id;

        for ($attempt = 0; $attempt < 3; $attempt++) {
            $current = $attempt === 0 ? $this : self::findOrFail($id);
            $oldQuota = (int) $current->quota;
            $currentSlots = (int) $current->slotsAvailable;
            $taken = $oldQuota - $currentSlots;

            if ($newQuota < $taken) {
                return ['ok' => false, 'taken' => $taken, 'category' => null];
            }

            $delta = $newQuota - $oldQuota;
            $set = $data;
            $set['quota'] = $newQuota;
            if (isset($set['price'])) {
                $set['price'] = array_merge((array) $current->price, $set['price']);
            }
            $set['updated_at'] = new UTCDateTime((int) floor(microtime(true) * 1000));

            $filter = ['_id' => $mongoId, 'quota' => $oldQuota];
            if ($delta < 0) {
                $filter['slotsAvailable'] = ['$gte' => -$delta];
            }

            $update = ['$set' => $set];
            if ($delta !== 0) {
                $update['$inc'] = ['slotsAvailable' => $delta];
            }

            $updated = self::raw(fn ($collection) => $collection->findOneAndUpdate(
                $filter,
                $update,
                ['returnDocument' => FindOneAndUpdate::RETURN_DOCUMENT_AFTER]
            ));

            if ($updated !== null) {
                return ['ok' => true, 'taken' => $taken, 'category' => $current->fresh()];
            }
        }

        $latest = self::findOrFail($id);

        return [
            'ok' => false,
            'taken' => (int) $latest->quota - (int) $latest->slotsAvailable,
            'category' => null,
        ];
    }
}
