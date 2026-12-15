import { Link, NavLink, Outlet, useNavigate } from 'react-router-dom';
import { useAuthStore } from '../../stores/authStore';
import { toast } from '../../stores/toastStore';
import {
  Mountains,
  User,
  Flag,
  Package,
  ArrowsLeftRight,
  ArrowsDownUp,
  CalendarBlank,
  SquaresFour,
  SealCheck,
  Users,
  Scan,
  Trophy,
  Circle,
  SignOut,
} from '@phosphor-icons/react';

export default function SidebarLayout({ title, links }) {
  const navigate = useNavigate();
  const user = useAuthStore((s) => s.user);
  const logout = useAuthStore((s) => s.logout);

  const onLogout = async (e) => {
    e.preventDefault();
    await logout();
    toast.success('You have been signed out.');
    navigate('/');
  };

  const getIconForLabel = (label) => {
    const l = label.toLowerCase();
    if (l.includes('dashboard')) return SquaresFour;
    if (l.includes('qualification')) return SealCheck;
    if (l.includes('participant')) return Users;
    if (l.includes('check-in') || l.includes('checkin')) return Scan;
    if (l.includes('result')) return Trophy;
    if (l.includes('profile')) return User;
    if (l.includes('my event') || l.includes('my race')) return Flag;
    if (l.includes('event') || l.includes('calendar')) return CalendarBlank;
    if (l.includes('transfer') || l.includes('bib')) return ArrowsLeftRight;
    if (l.includes('upgrade') || l.includes('downgrade') || l.includes('category')) return ArrowsDownUp;
    if (l.includes('kit')) return Package;
    return Circle;
  };

  const isOrganizer = title?.toLowerCase().includes('organizer');

  return (
    <div className="bg-gray-50 flex h-screen font-sans overflow-hidden">
      {/* SIDEBAR (COMPACT MODE) */}
      <div className="w-[260px] bg-[#0c2016] text-white p-4 flex flex-col justify-between border-r border-[#153123] h-screen overflow-hidden">
        {/* Bagian Atas */}
        <div>
          {/* Logo */}
          <div className="flex items-center gap-2 mb-6 mt-2">
            <div className="bg-[#d2f371] w-10 h-10 rounded-xl flex items-center justify-center text-[#0c2016]">
              <Mountains size={24} weight="bold" />
            </div>
            <Link to="/" className="font-bold text-[13px] tracking-widest leading-tight block">
              NUSANTARA TRAIL
              <br />
            </Link>
          </div>

          {/* Daftar Menu */}
          <p className="text-[10px] text-gray-400 font-bold mb-2 uppercase tracking-wider px-1">
            {isOrganizer ? 'Race Organizer' : 'Participant Portal'}
          </p>
          <ul className="space-y-0.5 text-[13px] font-medium">
            {links.map((l) => {
              const IconComponent = getIconForLabel(l.label);

              return (
                <li key={l.to}>
                  <NavLink
                    to={l.to}
                    end={l.end}
                    className={({ isActive }) =>
                      `${
                        isActive
                          ? 'bg-[#183626] text-white'
                          : 'text-gray-300 hover:text-white hover:bg-[#183626]'
                      } flex items-center justify-between py-2 px-3 rounded-lg transition-all`
                    }
                  >
                    {({ isActive }) => (
                      <>
                        <div className="flex items-center gap-2.5">
                          <IconComponent
                            size={18}
                            weight="regular"
                            className={isActive ? 'text-white' : 'text-gray-300'}
                          />
                          <span>{l.label}</span>
                        </div>
                        {isActive && <div className="w-1 h-4 bg-orange-500 rounded-full" />}
                      </>
                    )}
                  </NavLink>
                </li>
              );
            })}
          </ul>
        </div>

        {/* Bagian Bawah */}
        <div className="mb-2">
          {/* Box Bantuan */}
          <div className="bg-[#183626] p-3 rounded-xl mb-3">
            <h3 className="font-bold text-[13px] mb-1 text-white">Need help?</h3>
            <p className="text-[11px] text-gray-300 mb-2 leading-relaxed">
              Participant support: Mon–Fri,
              <br />
              09:00–17:00 WIB.
            </p>
            <a
              href="mailto:peserta@nusantaratrail.id"
              className="text-[#d2f371] text-[11px] font-bold hover:underline"
            >
              peserta@nusantaratrail.id
            </a>
          </div>

          {/* User Mini Profile */}
          <div className="flex items-center justify-between px-1">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 bg-[#fde9de] rounded-full flex items-center justify-center text-[#0c2016] font-bold text-xs">
                {user?.name?.charAt(0).toUpperCase() || 'U'}
              </div>
              <div>
                <p className="font-bold text-[13px] text-white leading-tight truncate w-[100px]">
                  {user?.name || 'Guest User'}
                </p>
                <p className="text-[10px] text-gray-400 truncate w-[100px]">
                  {user?.email || 'No Email'}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onLogout}
              title="Logout"
              className="text-gray-400 hover:text-white transition-colors"
            >
              <SignOut size={20} />
            </button>
          </div>
        </div>
      </div>

      {/* MAIN CONTENT */}
      <div className="flex-1 p-8 overflow-y-auto bg-[#f8f7f2]">
        <Outlet />
      </div>
    </div>
  );
}