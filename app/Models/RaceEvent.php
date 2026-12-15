<?php

namespace App\Models;

use MongoDB\Laravel\Eloquent\Model;

class RaceEvent extends Model
{
    protected $connection = 'mongodb';

    protected $fillable = [
        'created_by',
        'name',
        'slug',
        'description',
        'location',
        'eventDate',
        'startTime',
        'organizer',
        'contactEmail',
        'timezone',
        'currency',
        'registrationOpenAt',
        'registrationCloseAt',
        'transferDeadline',
        'categoryChangeDeadline',
        'bannerUrl',
        'status',
        'bibSequence',
        'kitDate',
        'kitStartTime',
        'kitEndTime',
        'kitVenue',
        'kitAddress',
        'kitMapUrl',
        'bannerPath',
    ];

    protected $casts = [
        'location' => 'array',
        'eventDate' => 'datetime',
        'registrationOpenAt' => 'datetime',
        'registrationCloseAt' => 'datetime',
        'transferDeadline' => 'datetime',
        'categoryChangeDeadline' => 'datetime',
        'bibSequence' => 'integer',
        'kitDate' => 'datetime',
    ];

    public function stateFor(int $slotsLeft, int $quotaTotal): string
    {
        $now = now();
        if ($this->registrationOpenAt && $now->lt($this->registrationOpenAt))
            return 'opening_soon';
        if ($this->registrationCloseAt && $now->gt($this->registrationCloseAt))
            return 'closed';
        if ($quotaTotal > 0 && $slotsLeft <= 0)
            return 'waitlist';
        if ($quotaTotal > 0 && $slotsLeft <= $quotaTotal * 0.25)
            return 'spots_left';
        return 'open';
    }

    protected $appends = ['bannerUrl'];

    public function getBannerUrlAttribute($value)
    {
        $raw = $value ?? ($this->attributes['bannerUrl'] ?? null);
        if ($raw && str_starts_with($raw, '/storage/')) {
            return rtrim(config('app.url'), '/') . $raw;
        }
        return $raw;
    }
}