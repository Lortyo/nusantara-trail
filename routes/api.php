<?php

use Illuminate\Support\Facades\Route;
use App\Http\Controllers\Api\AuthController;
use App\Http\Controllers\Api\EventController;
use App\Http\Controllers\Api\ProfileController;
use App\Http\Controllers\AdminEventController;
use App\Http\Controllers\Api\CategoryController;
use App\Http\Controllers\Api\RegistrationController;
use App\Http\Controllers\Api\PaymentController;
use App\Http\Controllers\Api\OrganizerController;
use App\Http\Controllers\Api\ResultController;
use App\Http\Controllers\Api\TransferController;

Route::prefix('v1')->group(function () {

    // ================== PUBLIC ==================
    Route::prefix('auth')->group(function () {
        Route::post('register', [AuthController::class, 'register']);
        Route::post('login', [AuthController::class, 'login']);

        // ================== Butuh Token ==================
        Route::middleware('auth:api')->group(function () {
            Route::post('logout', [AuthController::class, 'logout']);
            Route::post('refresh', [AuthController::class, 'refresh']);
            Route::get('me', [AuthController::class, 'me']);
        });
    });

    Route::get('events', [EventController::class, 'index']);
    Route::get('events/{id}', [EventController::class, 'show']);
    Route::get('events/{eventId}/categories', [CategoryController::class, 'index']);

    Route::post('payments/notification', [PaymentController::class, 'notification']);

    Route::get('events/{id}/entry-list', [EventController::class, 'entryList']);
    Route::get('events/{eventId}/results', [ResultController::class, 'index']);

    // ================== PROTECTED ROUTES ==================
    Route::middleware('auth:api')->group(function () {
        Route::get('profile', [ProfileController::class, 'show']);
        Route::put('profile', [ProfileController::class, 'update']);

        Route::post('registrations', [RegistrationController::class, 'store']);
        Route::get('registrations/my', [RegistrationController::class, 'my']);
        Route::get('registrations/{id}', [RegistrationController::class, 'show']);
        Route::delete('registrations/{id}', [RegistrationController::class, 'destroy']);
        Route::get('registrations/{id}/credential', [RegistrationController::class, 'credential']);
        Route::post('registrations/{id}/change-category', [RegistrationController::class, 'changeCategory']);
        
        Route::post('payments/checkout', [PaymentController::class, 'checkout']);
        Route::get('payments/{orderId}', [PaymentController::class, 'show']);   

        Route::get('transfers', [TransferController::class, 'index']);
        Route::post('registrations/{id}/transfer', [TransferController::class, 'store']);
        Route::patch('transfers/{id}', [TransferController::class, 'respond']);

        Route::post('registrations/{id}/qualification', [RegistrationController::class, 'submitQualification']);
        

        // ================== ADMIN ONLY ROUTES ==================
        Route::middleware('admin')->group(function () {
            Route::post('events', [AdminEventController::class, 'store']);
            Route::put('events/{id}', [AdminEventController::class, 'update']);
            Route::delete('events/{id}', [AdminEventController::class, 'destroy']);
            Route::patch('events/{id}/status', [EventController::class, 'changeStatus']);

            Route::post('events/{eventId}/categories', [CategoryController::class, 'store']);

            Route::put('categories/{id}', [CategoryController::class, 'update']);
            Route::delete('categories/{id}', [CategoryController::class, 'destroy']);

            Route::get('organizer/registrations', [OrganizerController::class, 'registrations']);

            Route::get('organizer/registrations', [OrganizerController::class, 'registrations']);
            Route::post('organizer/events/{eventId}/registrations', [OrganizerController::class, 'storeRegistration']);
            Route::put('organizer/registrations/{id}', [OrganizerController::class, 'updateRegistration']);
            Route::post('organizer/registrations/{id}/email', [OrganizerController::class, 'emailRegistration']);

            Route::post('organizer/checkin/scan', [OrganizerController::class, 'scan']);

            Route::get('organizer/dashboard/summary', [OrganizerController::class, 'dashboardSummary']);

            Route::post('organizer/events/{eventId}/results', [ResultController::class, 'store']);

            Route::put('organizer/results/{id}', [ResultController::class, 'update']);

            Route::get('organizer/events', [EventController::class, 'adminIndex']);
            Route::get('organizer/events/{id}', [EventController::class, 'adminShow']);

            Route::get('organizer/qualifications', [OrganizerController::class, 'qualifications']);
            Route::patch('organizer/qualifications/{id}', [OrganizerController::class, 'reviewQualification']);
        });
    });
});

// ============ WEBHOOKS & HEALTH CHECK ============
Route::post('/midtrans/notification', [\App\Http\Controllers\PaymentController::class, 'notification']);

Route::get('/health', function () {
    return response()->json([
        'status' => 'OK',
        'timestamp' => now(),
        'service' => 'Nusantara Trail API',
    ]);
});