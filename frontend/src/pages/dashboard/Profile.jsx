import { useEffect, useState } from 'react';
import { getErrorMessage } from '../../api/client';
import { profileAPI } from '../../api/profile';
import Field from '../../components/ui/Field';
import Spinner from '../../components/ui/Spinner';
import { COUNTRIES } from '../../lib/countries';
import { getFieldErrors } from '../../lib/errors';
import { useAuthStore } from '../../stores/authStore';
import { toast } from '../../stores/toastStore';

const EMPTY = {
  fullName: '', bibName: '', gender: 'male', dateOfBirth: '', bloodType: '', nationality: 'ID',
  phone: '', address: '', city: '', country: 'Indonesia', postalCode: '',
  identity_type: 'KTP', identity_number: '', itraId: '', utmbId: '',
  emergency_name: '', emergency_phone: '', emergency_relationship: '',
};

const BLOOD = [['', 'Unknown'], ['A', 'A'], ['B', 'B'], ['AB', 'AB'], ['O', 'O']];

const REQUIRED_KEYS = [
  'fullName', 'bibName', 'gender', 'dateOfBirth', 'nationality',
  'phone', 'address', 'city', 'country',
  'identity_type', 'identity_number',
  'emergency_name', 'emergency_phone', 'emergency_relationship',
];

function formatDate(dateStr) {
  if (!dateStr) return '-';
  const date = new Date(dateStr);
  if (Number.isNaN(date.getTime())) return dateStr;
  return date.toLocaleDateString('en-GB', { day: '2-digit', month: 'long', year: 'numeric' });
}

function getInitials(name) {
  if (!name) return 'US';
  return name.trim().slice(0, 2).toUpperCase();
}

function InfoBox({ label, value }) {
  return (
    <div>
      <label className="text-[10px] font-bold text-gray-400 uppercase tracking-wider">
        {label}
      </label>
      <div className="bg-gray-50/80 border border-gray-100 p-3 rounded-lg mt-1 text-sm font-medium text-gray-800">
        {value || '-'}
      </div>
    </div>
  );
}

export default function Profile() {
  const user = useAuthStore((s) => s.user);
  const [form, setForm] = useState({ ...EMPTY, fullName: user?.name ?? '' });
  const [savedProfile, setSavedProfile] = useState(null);
  const [isEditing, setIsEditing] = useState(false);
  const [errors, setErrors] = useState({});
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    profileAPI
      .get()
      .then((res) => {
        const p = res.data;
        const loaded = Object.fromEntries(Object.keys(EMPTY).map((k) => [k, p[k] ?? EMPTY[k]]));
        loaded.dateOfBirth = String(p.dateOfBirth ?? '').slice(0, 10);
        setForm(loaded);
        setSavedProfile(loaded);
      })
      .catch((err) => {
        if (err.response?.status !== 404) {
          toast.error(getErrorMessage(err));
        }
      })
      .finally(() => setLoading(false));
  }, []);

  const onChange = (e) => {
    const { name, value } = e.target;
    setForm((f) => ({ ...f, [name]: value }));
    setErrors((er) => ({ ...er, [name]: undefined }));
  };

  const bind = (name) => ({ name, value: form[name] ?? '', onChange, error: errors[name] });

  const handleCancelEdit = () => {
    setForm(savedProfile ? { ...savedProfile } : { ...EMPTY, fullName: user?.name ?? '' });
    setErrors({});
    setIsEditing(false);
  };

  const onSubmit = async (e) => {
    e.preventDefault();
    setSaving(true);
    setErrors({});
    try {
      await profileAPI.update(form);
      setSavedProfile({ ...form });
      setIsEditing(false);
      toast.success('Profile saved.');
    } catch (err) {
      setErrors(getFieldErrors(err));
      toast.error(getErrorMessage(err, 'Could not save your profile.'));
    } finally {
      setSaving(false);
    }
  };

  if (loading) return <Spinner />;

  const profile = savedProfile;
  const isComplete = profile && REQUIRED_KEYS.every((k) => Boolean(String(profile[k] ?? '').trim()));
  const displayName = profile?.fullName || user?.name || '-';
  const nationalityLabel =
    COUNTRIES.find(([code]) => code === profile?.nationality)?.[1] || profile?.nationality || '-';

  return (
    <div className="mx-auto max-w-5xl pb-6">
      {/* Alert Jika Profil Belum Lengkap */}
      {!isComplete && !isEditing && (
        <div className="mb-6 p-4 bg-amber-50 border border-amber-200 text-amber-800 text-sm rounded-2xl flex flex-col sm:flex-row gap-3 justify-between sm:items-center">
          <div>
            <p className="font-bold">Profil Anda belum lengkap!</p>
            <p className="text-xs text-amber-700 mt-0.5">
              Silakan isi data diri Anda terlebih dahulu sebelum melakukan pendaftaran event.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setIsEditing(true)}
            className="bg-amber-600 hover:bg-amber-700 text-white font-bold text-xs px-4 py-2 rounded-xl transition self-start sm:self-auto"
          >
            Isi Profil Sekarang
          </button>
        </div>
      )}

      {/* Header */}
      <div className="flex flex-col sm:flex-row justify-between sm:items-center gap-4 mb-6">
        <div>
          <p className="text-orange-500 text-[11px] font-bold uppercase mb-1 tracking-wider">
            Participant Account
          </p>
          <h2 className="text-3xl font-bold text-gray-900">Participant profile</h2>
          <p className="text-sm text-gray-500 mt-1">
            Make sure your identity and contact details are up to date before race day.
          </p>
        </div>
        <span className="bg-white px-4 py-2 rounded-full shadow-sm text-sm font-semibold flex items-center gap-2 border border-gray-200 self-start sm:self-auto">
          <span className="w-2 h-2 bg-green-500 rounded-full" /> Nusantara Trail Series
        </span>
      </div>

      {/* Top Cards (Profile & Race Credential) */}
      <div className="flex flex-col lg:flex-row gap-6 mb-6">
        {/* Main Profile Info */}
        <div className="bg-white p-6 rounded-2xl shadow-sm flex-1 flex items-center justify-between gap-4 border border-gray-100">
          <div className="flex items-center gap-4">
            <div className="w-16 h-16 shrink-0 bg-[#d9ebd4] rounded-full flex items-center justify-center font-bold text-xl text-[#2e7d32]">
              {getInitials(displayName)}
            </div>
            <div>
              <h3 className="font-bold text-lg text-gray-900">{displayName}</h3>
              <p className="text-sm text-gray-500 mt-0.5 capitalize">
                {profile?.gender || '-'} • {profile?.city || '-'} • {profile?.country || '-'}
              </p>
              {profile?.bibName && (
                <p className="text-xs text-gray-400 mt-1">
                  BIB Name: <span className="font-semibold text-gray-700">{profile.bibName}</span>
                </p>
              )}
            </div>
          </div>
          <span
            className={`${
              isComplete ? 'bg-[#e4f5e8] text-[#2e7d32]' : 'bg-gray-100 text-gray-500'
            } text-[10px] font-bold px-3 py-1.5 rounded-full uppercase tracking-wide shrink-0`}
          >
            Profile {isComplete ? '100%' : 'Incomplete'}
          </span>
        </div>

        {/* Race Credential */}
        <div className="bg-white p-6 rounded-2xl shadow-sm w-full lg:w-[300px] border border-gray-100">
          <div className="flex justify-between items-center mb-4">
            <h4 className="font-bold text-sm text-gray-900">Race credential</h4>
            <span
              className={`${
                isComplete ? 'bg-[#e4f5e8] text-[#2e7d32]' : 'bg-gray-100 text-gray-500'
              } text-[10px] font-bold px-2 py-1 rounded uppercase tracking-wide`}
            >
              {isComplete ? 'Active' : 'Inactive'}
            </span>
          </div>
          <div className="flex justify-between gap-4">
            <div>
              <p className="text-[10px] font-bold text-gray-400 uppercase tracking-wider mb-1">
                ITRA ID
              </p>
              <p className="font-bold text-xl text-gray-900">{profile?.itraId || '-'}</p>
            </div>
            <div>
              <p className="text-[10px] font-bold text-gray-400 uppercase tracking-wider mb-1">
                UTMB Index
              </p>
              <p className="font-bold text-xl text-gray-900">{profile?.utmbId || '-'}</p>
            </div>
          </div>
        </div>
      </div>

      {/* MODE EDIT: Form Lengkap */}
      {isEditing ? (
        <form onSubmit={onSubmit} className="space-y-6">
          <div className="bg-white p-6 rounded-2xl shadow-sm border border-gray-100">
            <div className="flex flex-wrap justify-between items-center gap-3 mb-6">
              <div>
                <h4 className="font-bold text-lg text-gray-900">Edit participant profile</h4>
                <p className="text-xs text-gray-500 mt-0.5">
                  All fields except blood type, postal code, ITRA and UTMB IDs are required before race registration.
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleCancelEdit}
                  disabled={saving}
                  className="bg-gray-100 hover:bg-gray-200 transition-colors text-gray-700 px-4 py-2 rounded-lg text-sm font-bold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="bg-black hover:bg-gray-800 transition-colors text-white px-5 py-2 rounded-lg text-sm font-bold disabled:opacity-60"
                >
                  {saving ? 'Saving...' : 'Save Profile'}
                </button>
              </div>
            </div>

            <div className="space-y-6">
              {/* Personal */}
              <div>
                <h5 className="text-xs font-bold uppercase tracking-wider text-gray-400 mb-3">
                  Personal Information
                </h5>
                <div className="grid sm:grid-cols-2 gap-4">
                  <Field label="Full name" {...bind('fullName')} required />
                  <Field label="Name on BIB" {...bind('bibName')} maxLength={30} required hint="Printed on your race bib." />
                  <Field label="Gender" {...bind('gender')} options={[['male', 'Male'], ['female', 'Female']]} />
                  <Field label="Date of birth" type="date" {...bind('dateOfBirth')} required />
                  <Field label="Blood type" {...bind('bloodType')} options={BLOOD} />
                  <Field
                    label="Nationality"
                    {...bind('nationality')}
                    options={COUNTRIES}
                    hint="Indonesia uses the local race fee; other countries pay the foreigner fee."
                  />
                </div>
              </div>

              {/* Identity */}
              <div className="pt-4 border-t border-gray-100">
                <h5 className="text-xs font-bold uppercase tracking-wider text-gray-400 mb-3">
                  Identity & Race Credentials
                </h5>
                <div className="grid sm:grid-cols-2 gap-4">
                  <Field label="ID type" {...bind('identity_type')} options={[['KTP', 'KTP'], ['Passport', 'Passport'], ['SIM', 'SIM']]} />
                  <Field label="ID number" {...bind('identity_number')} required />
                  <Field label="ITRA ID (optional)" {...bind('itraId')} />
                  <Field label="UTMB ID (optional)" {...bind('utmbId')} />
                </div>
              </div>

              {/* Contact */}
              <div className="pt-4 border-t border-gray-100">
                <h5 className="text-xs font-bold uppercase tracking-wider text-gray-400 mb-3">
                  Contact & Address
                </h5>
                <div className="grid sm:grid-cols-2 gap-4">
                  <Field label="Phone" type="tel" {...bind('phone')} required />
                  <Field label="Postal code" {...bind('postalCode')} />
                  <Field label="Address" {...bind('address')} required />
                  <Field label="City" {...bind('city')} required />
                  <Field label="Country" {...bind('country')} required />
                </div>
              </div>

              {/* Emergency Contact */}
              <div className="pt-4 border-t border-gray-100">
                <h5 className="text-xs font-bold uppercase tracking-wider text-gray-400 mb-3">
                  Emergency Contact
                </h5>
                <div className="grid sm:grid-cols-3 gap-4">
                  <Field label="Name" {...bind('emergency_name')} required />
                  <Field label="Phone" type="tel" {...bind('emergency_phone')} required />
                  <Field label="Relationship" {...bind('emergency_relationship')} required />
                </div>
              </div>
            </div>
          </div>
        </form>
      ) : (
        /* MODE VIEW: Tampilan Dashboard */
        <>
          {/* Personal Information Section */}
          <div className="bg-white p-6 rounded-2xl shadow-sm border border-gray-100 mb-6">
            <div className="flex justify-between items-center mb-6">
              <h4 className="font-bold text-lg text-gray-900">Personal information</h4>
              <button
                type="button"
                onClick={() => setIsEditing(true)}
                className="bg-black hover:bg-gray-800 transition-colors text-white px-5 py-2 rounded-lg text-sm font-bold inline-block"
              >
                {profile ? 'Edit Profile' : 'Fill Profile'}
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <InfoBox label="Full Name" value={profile?.fullName} />
              <InfoBox label="Name on BIB" value={profile?.bibName} />
              <InfoBox
                label={`Identity Number ${profile?.identity_type ? `(${profile.identity_type})` : ''}`}
                value={profile?.identity_number}
              />
              <InfoBox label="Date of Birth" value={formatDate(profile?.dateOfBirth)} />
              <InfoBox label="Blood Type" value={profile?.bloodType} />
              <InfoBox label="Nationality" value={nationalityLabel} />
              <InfoBox label="Email" value={user?.email} />
              <InfoBox label="Mobile Number" value={profile?.phone} />
            </div>
          </div>

          {/* Bottom Section (Address & Emergency Contact) */}
          <div className="flex flex-col md:flex-row gap-6">
            {/* Runner Address */}
            <div className="bg-white p-6 rounded-2xl shadow-sm flex-1 border border-gray-100">
              <h4 className="font-bold text-base text-gray-900 mb-4">Runner address</h4>
              <p
                className={`text-sm leading-relaxed pr-4 ${
                  profile?.address ? 'text-gray-500' : 'text-gray-400 italic'
                }`}
              >
                {profile?.address
                  ? `${profile.address}, ${profile.city}, ${profile.country} ${profile.postalCode || ''}`.trim()
                  : 'Belum ada data alamat yang diisi.'}
              </p>
            </div>

            {/* Emergency Contact */}
            <div className="bg-white p-6 rounded-2xl shadow-sm flex-1 border border-gray-100">
              <h4 className="font-bold text-base text-gray-900 mb-4">Emergency contact</h4>
              <div className="flex items-start justify-between gap-4">
                <div>
                  <h5 className="font-bold text-sm text-gray-900">
                    {profile?.emergency_name || '-'}
                  </h5>
                  <p className="text-sm text-gray-500 mt-1">
                    {profile?.emergency_relationship || '-'} • {profile?.emergency_phone || '-'}
                  </p>
                </div>
                {profile?.emergency_name && (
                  <span className="bg-[#e4f5e8] text-[#2e7d32] text-[10px] font-bold px-2 py-1 rounded uppercase tracking-wider shrink-0">
                    Verified
                  </span>
                )}
              </div>
            </div>
          </div>
        </>
      )}
    </div>
  );
}