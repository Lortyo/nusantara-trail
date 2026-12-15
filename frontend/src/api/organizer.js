import apiClient from './client';

export const organizerAPI = {
  events: (params) => apiClient.get('/organizer/events', { params }),
  event: (id) => apiClient.get(`/organizer/events/${id}`),
  registrations: (params) => apiClient.get('/organizer/registrations', { params }),
  createRegistration: (eventId, data) =>
    apiClient.post(`/organizer/events/${eventId}/registrations`, data),
  updateRegistration: (id, data) =>
    apiClient.put(`/organizer/registrations/${id}`, data),
  emailRegistration: (id, data) =>
    apiClient.post(`/organizer/registrations/${id}/email`, data),
  qualifications: (params) => apiClient.get('/organizer/qualifications', { params }),
  reviewQualification: (id, data) => apiClient.patch(`/organizer/qualifications/${id}`, data),
  exportCsv: (params) =>
    apiClient.get('/organizer/dashboard/export', { params, responseType: 'blob' }),
  scan: (data) => apiClient.post('/organizer/checkin/scan', data),
  summary: (params) => apiClient.get('/organizer/dashboard/summary', { params }),
  inputResults: (eventId, results) =>
    apiClient.post(`/organizer/events/${eventId}/results`, { results }),
  updateResult: (id, data) => apiClient.put(`/organizer/results/${id}`, data),
};