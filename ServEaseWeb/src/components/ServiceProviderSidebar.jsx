import { useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { LogOut } from 'lucide-react';
import { getMyProviderProfile, logout, setActiveMode } from '../api/client';
import { useAuth } from '../context/auth_context';
import useSidebarCollapsed from '../hooks/SidebarCollapse';
import fullLogo from '../assets/servease_web_sidebar.png';
import iconLogo from '../assets/servease_icon.png';
import dashboardIconWhite from '../assets/icon_dashboard_white.png';
import dashboardIconBlack from '../assets/icon_dashboard_black.png';
import requestIconWhite from '../assets/icon_request_white.png';
import requestIconBlack from '../assets/icon_request.png';
import toolsIconWhite from '../assets/icon_tools_white.png';
import toolsIconBlack from '../assets/icon_tools.png';
import hamburgerIcon from '../assets/icon_hamburger.png';
import dropdownIcon from '../assets/icon_dropdown.png';
import switchAccountIcon from '../assets/icon_switch_account.png';
import MessagingWidget from './MessagingWidget';
import Notifications from './Notifications';
import UserAvatar from './UserAvatar';

const EXPANDED_WIDTH = 229;
const COLLAPSED_WIDTH = 84;

// Switch Account takes the provider back to their customer side.
const CUSTOMER_HOME_PATH = '/customer/dashboard';

// Name + email in the dropdown open the provider's profile (ServiceProviderProfile page).
// Adjust if the route in your router differs.
const PROVIDER_PROFILE_PATH = '/serviceprovider/profile';

// "Mark Frederick Cerillo" -> "MC"
const getInitials = (name = '') => {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '';
  const first = parts[0][0];
  const last = parts.length > 1 ? parts[parts.length - 1][0] : '';
  return (first + last).toUpperCase();
};

// Earnings is no longer a tab: it opens from "View" on the Dashboard's Earnings card, so the
// Dashboard tab stays highlighted while the Earnings screen is open.
const EARNINGS_PATH = '/serviceprovider/earnings';

// History is not a tab either: it opens from "View All" on the Dashboard's History card (and its
// details open from a row), so the Dashboard tab stays highlighted for all of /serviceprovider/history.
const HISTORY_PATH = '/serviceprovider/history';

// Messages is not a tab: it is the floating message button (MessagingWidget) at the bottom-right.
const NAV_ITEMS = [
  {
    label: 'Dashboard',
    to: '/serviceprovider/dashboard',
    iconActive: dashboardIconWhite,
    iconInactive: dashboardIconBlack,
  },
  {
    label: 'Service Requests',
    to: '/serviceprovider/requests',
    iconActive: requestIconWhite,
    iconInactive: requestIconBlack,
  },
  {
    label: 'Active Jobs',
    to: '/serviceprovider/jobs',
    iconActive: toolsIconWhite,
    iconInactive: toolsIconBlack,
  },
];

export default function ServiceProviderSidebar({ children, initials }) {
  const [collapsed, setCollapsed] = useSidebarCollapsed();
  const [menuOpen, setMenuOpen] = useState(false);
  const [switchingAccount, setSwitchingAccount] = useState(false);
  const [switchError, setSwitchError] = useState('');
  const [providerPhotoUrl, setProviderPhotoUrl] = useState(null);
  const menuRef = useRef(null);
  const location = useLocation();
  const navigate = useNavigate();
  const { user, setUser } = useAuth();
  const shownInitials = initials || getInitials(user?.name);
  const firstName = user?.name?.trim().split(/\s+/)[0] || '';
  const width = collapsed ? COLLAPSED_WIDTH : EXPANDED_WIDTH;

  // Collapsed state lives in useSidebarCollapsed, so it survives tab changes (remounts).

  // Provider photos are stored on service_providers.profile_photo rather than users.photo_url.
  // Load the signed provider photo URL here as well, so the header matches the profile banner.
  useEffect(() => {
    if (!user) return undefined;
    let cancelled = false;
    getMyProviderProfile()
      .then((data) => {
        if (!cancelled) setProviderPhotoUrl(data?.photoUrl || null);
      })
      .catch(() => {}); // fall back to the account photo / initials
    return () => {
      cancelled = true;
    };
  }, [user]);

  // Close the account dropdown when clicking outside of it or pressing Escape.
  useEffect(() => {
    if (!menuOpen) return undefined;
    const onMouseDown = (e) => {
      if (menuRef.current && !menuRef.current.contains(e.target)) setMenuOpen(false);
    };
    const onKeyDown = (e) => {
      if (e.key === 'Escape') setMenuOpen(false);
    };
    document.addEventListener('mousedown', onMouseDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onMouseDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [menuOpen]);

  const handleProfileClick = () => {
    setMenuOpen(false);
    navigate(PROVIDER_PROFILE_PATH);
  };

  const handleSwitchAccount = async () => {
    if (switchingAccount) return;
    setSwitchingAccount(true);
    setSwitchError('');
    try {
      // Save the role before navigating so the next login restores customer mode.
      const { user: updatedUser } = await setActiveMode('customer');
      setUser(updatedUser);
      setMenuOpen(false);
      navigate(CUSTOMER_HOME_PATH);
    } catch (err) {
      setSwitchError(err.message || 'Unable to switch account. Please try again.');
    } finally {
      setSwitchingAccount(false);
    }
  };

  const handleLogout = () => {
    setMenuOpen(false);
    logout(); // removes the saved login token
    setUser(null); // clears the logged-in user in the app
    navigate('/login', { replace: true });
  };

  return (
    <div className="flex h-screen flex-col overflow-hidden">
      {/* Top header (same size as the admin/customer header) */}
      <header className="box-border flex h-[76px] flex-none items-center justify-between border-b border-black/15 bg-white">
        <div
          className="box-border flex h-full flex-none items-center justify-start overflow-hidden pl-5"
          style={{ width }}
        >
          <img
            src={collapsed ? iconLogo : fullLogo}
            alt="ServEase"
            className={collapsed ? 'h-8 w-8' : 'h-auto w-[136px]'}
          />
        </div>

        {/* Upper right: notification bell, user avatar, name + role, dropdown */}
        <div className="mr-4 flex flex-none items-center gap-4 sm:mr-[46px] sm:gap-[33px]">
          <Notifications viewer="provider" />

          <div ref={menuRef} className="relative">
            <button
              type="button"
              onClick={() => setMenuOpen((open) => !open)}
              aria-haspopup="menu"
              aria-expanded={menuOpen}
              className="flex cursor-pointer items-center gap-3 border-none bg-transparent p-0"
            >
              {/* Prefer the provider profile photo; fall back to the account photo / initials */}
              <UserAvatar
                name={user?.name}
                src={providerPhotoUrl || user?.photoUrl}
                initials={shownInitials}
                sizeClass="h-[50px] w-[50px]"
                textClass="text-[24px] leading-[29px]"
              />

              <span className="hidden flex-col items-start text-left sm:flex">
                <span className="font-[Inter] text-[16px] font-bold leading-[19px] text-black">
                  {firstName}
                </span>
                {/* TODO: replace with the account's role from the backend if it differs */}
                <span className="font-[Inter] text-[15px] font-normal leading-[18px] text-[#7C7979]">
                  provider
                </span>
              </span>

              <img src={dropdownIcon} alt="" className="ml-1 h-2 w-[14px] flex-none" />
            </button>

            {menuOpen && (
              <div
                role="menu"
                className="absolute right-0 top-full z-50 mt-2 box-border w-[260px] rounded-[4px] border border-black/15 bg-white px-5 py-4 font-[Inter] shadow-[0_4px_12px_rgba(0,0,0,0.08)]"
              >
                <button
                  type="button"
                  role="menuitem"
                  onClick={handleProfileClick}
                  className="m-0 mb-4 block w-full cursor-pointer border-none bg-transparent p-0 text-left"
                >
                  <span className="block truncate text-[18px] font-bold leading-[22px] text-black">
                    {user?.name}
                  </span>
                  <span className="block truncate text-[16px] font-normal leading-[24px] text-[#5B5959]">
                    {user?.email}
                  </span>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  onClick={handleSwitchAccount}
                  disabled={switchingAccount}
                  className="m-0 mb-4 flex w-full cursor-pointer items-center gap-3 border-none bg-transparent p-0 text-left text-[16px] font-normal leading-[19px] text-[#292727] disabled:cursor-wait disabled:opacity-60"
                >
                  <img src={switchAccountIcon} alt="" className="h-[22px] w-[22px] flex-none object-contain" />
                  {switchingAccount ? 'Switching Account...' : 'Switch as Customer'}
                </button>
                {switchError && (
                  <p role="alert" className="m-0 mb-4 text-[13px] leading-[18px] text-[#B91C1C]">
                    {switchError}
                  </p>
                )}
                <button
                  type="button"
                  role="menuitem"
                  onClick={handleLogout}
                  className="flex cursor-pointer items-center gap-3 border-none bg-transparent p-0 text-[16px] font-normal leading-[19px] text-[#7B1E12]"
                >
                  <LogOut size={22} color="#7B1E12" />
                  Log out
                </button>
              </div>
            )}
          </div>
        </div>
      </header>

      <div className="flex min-h-0 flex-1">
        {/* Sidebar (same padding and item sizes as the admin/customer sidebar) */}
        <nav
          className="box-border flex flex-none flex-col border-r border-black/15 bg-white px-[15px] pb-5 pt-4 transition-[width] duration-200"
          style={{ width }}
        >
          {NAV_ITEMS.map((item) => {
            const active =
              location.pathname.startsWith(item.to) ||
              (item.to === '/serviceprovider/dashboard' &&
                (location.pathname.startsWith(EARNINGS_PATH) || location.pathname.startsWith(HISTORY_PATH)));
            return (
              <Link
                key={item.to}
                to={item.to}
                title={collapsed ? item.label : undefined}
                className={`mb-[14px] box-border flex items-center gap-[10px] rounded-[10px] p-[10px] no-underline ${
                  collapsed ? 'justify-center' : 'justify-start'
                } ${active ? 'bg-gradient-to-r from-[#005FCA] to-[#04A5A5]' : ''}`}
              >
                <img
                  src={active ? item.iconActive : item.iconInactive}
                  alt=""
                  className="h-[22px] w-[22px] flex-none object-contain"
                />
                {!collapsed && (
                  <span
                    className={`whitespace-nowrap font-[Quicksand] text-[12px] font-bold leading-[130%] ${
                      active ? 'text-white' : 'text-black'
                    }`}
                  >
                    {item.label}
                  </span>
                )}
              </Link>
            );
          })}

          <hr className="mx-[10px] mb-0 mt-[6px] border-0 border-t border-black/15" />

          <div className="flex-1" />

          <button
            type="button"
            onClick={() => setCollapsed((c) => !c)}
            aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            className={`mb-[6px] flex cursor-pointer items-center gap-3 rounded-md border-none bg-transparent p-[7px] text-left ${
              collapsed ? 'justify-center' : 'justify-start'
            }`}
          >
            <img src={hamburgerIcon} alt="" className="h-[22px] w-[22px]" />
            {!collapsed && (
              <span className="whitespace-nowrap font-[Quicksand] text-[14px] font-bold leading-[130%] text-black">
                Collapse
              </span>
            )}
          </button>
        </nav>

        <main className="min-w-0 flex-1 overflow-y-auto bg-white">{children}</main>
      </div>

      {/* Floating messages button + chat popups (bottom-right of every provider screen) */}
      <MessagingWidget viewer="provider" />
    </div>
  );
}