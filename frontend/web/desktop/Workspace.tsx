import Appointments from './Appointments';
import { useNotifications } from '../../src/context/NotificationContext';
import { useEffect, useState, type ReactNode } from 'react';
import { useAuth } from '../../src/context/AuthContext';
import { HousingReadyContext } from '../../src/components/HousingGate';
import { landlordApi, tenantApi } from '../../src/services/leaseService';
import { MyUnit, Properties, Tenants } from './Housing';
import { Review } from './Review';
import { Baseline, TenantBaseline } from './Baseline';
import { ReportMaintenance } from './ReportMaintenance';
import { Guided, Submitted } from './Guided';
import { Settings } from './Settings';
import Account from './Account';
import { ConditionHistory, Documents, Report } from './Records';
import {
  Inspections,
  Maintenance,
  MaintenanceDetail,
  Notifications,
  Schedule,
  Templates,
} from './Workflows';
import { LandlordHome, TenantHome } from './Home';
import { Feedback, Link, LoadState, Title, useAction, useResource } from './ui';
import home from './icons/home.svg?url';
import properties from './icons/properties.svg?url';
import tenants from './icons/tenants.svg?url';
import inspections from './icons/inspections.svg?url';
import review from './icons/review.svg?url';
import maintenance from './icons/maintenance.svg?url';
import history from './icons/history.svg?url';
import documents from './icons/documents.svg?url';
import notifications from './icons/notifications.svg?url';
import settings from './icons/settings.svg?url';
import './desktop.css';

type Role = 'landlord' | 'tenant';
type Item = { label: string; path: string; icon: string };
const navHome = { label: 'Home', path: '', icon: home };
const navInspection = {
  label: 'Inspections',
  path: '/inspections',
  icon: inspections,
};
const navHistory = {
  label: 'Condition history',
  path: '/history',
  icon: history,
};
const navMaintenance = {
  label: 'Maintenance',
  path: '/maintenance',
  icon: maintenance,
};
const navDocuments = {
  label: 'Documents',
  path: '/documents',
  icon: documents,
};
const secondary = [
  { label: 'Notifications', path: '/notifications', icon: notifications },
  { label: 'Settings', path: '/settings', icon: settings },
];
const menus: Record<Role, Item[]> = {
  landlord: [
    navHome,
    { label: 'Properties', path: '/properties', icon: properties },
    { label: 'Tenants', path: '/tenants', icon: tenants },
    navInspection,
    { label: 'AI review', path: '/review', icon: review },
    navMaintenance,
    navHistory,
    navDocuments,
  ],
  tenant: [
    navHome,
    { label: 'My unit', path: '/unit', icon: properties },
    navInspection,
    navMaintenance,
    navHistory,
    navDocuments,
  ],
};

export function useDesktopLocation() {
  const [location, setLocation] = useState(() => window.location.pathname);
  useEffect(() => {
    const update = () => setLocation(window.location.pathname);
    window.addEventListener('popstate', update);
    window.addEventListener('leaseguard:navigation', update);
    return () => {
      window.removeEventListener('popstate', update);
      window.removeEventListener('leaseguard:navigation', update);
    };
  }, []);
  return location;
}

export default function Workspace({
  role,
  path,
  fallback,
}: {
  role: Role;
  path: string;
  fallback: ReactNode;
}) {
  const { user, signOut } = useAuth();
  const { unread } = useNotifications();
  const action = useAction();
  const housing = useResource(role === 'landlord' ? loadLandlord : loadTenant);
  const base = `/${role}`;
  const refreshHousing = housing.refresh;
  const needsOnboarding =
    housing.value && (!housing.value.consented || housing.value.pending);
  useEffect(() => {
    if (path !== base && !path.startsWith(base + '/')) {
      window.history.replaceState(window.history.state, '', base);
      window.dispatchEvent(new Event('leaseguard:navigation'));
    }
  }, [base, path]);
  const itemPath = path.startsWith(base + '/') ? path.slice(base.length) : '';
  const route = itemPath.replace(/\/$/, '');
  const page = route.split('/')[1];
  const activePath =
    page === 'property'
      ? '/properties'
      : page === 'inspection'
      ? role === 'landlord'
        ? '/review'
        : '/inspections'
      : ['profile', 'security', 'privacy'].includes(page)
      ? '/settings'
      : [
          'baseline',
          'tour',
          'schedule',
          'appointments',
          'availability',
          'submitted',
          'photo',
        ].includes(page)
      ? '/inspections'
      : page
      ? `/${page}`
      : '';
  const active = [...menus[role], ...secondary].find(
    item => item.path === activePath,
  );
  const roleName = role === 'landlord' ? 'Landlord' : 'Tenant';
  let content: ReactNode = null;
  if (route === '')
    content = role === 'landlord' ? <LandlordHome /> : <TenantHome />;
  if (role === 'landlord' && page === 'properties')
    content = <Properties route={route} />;
  if (role === 'landlord' && route === '/tenants') content = <Tenants />;
  if (role === 'tenant' && route === '/unit') content = <MyUnit />;
  if (route === '/inspections') content = <Inspections role={role} />;
  if (role === 'landlord' && route === '/inspections/templates')
    content = <Templates />;
  if (role === 'landlord' && route === '/inspections/schedule')
    content = <Schedule />;
  if (role === 'landlord' && route === '/review')
    content = <Inspections role={role} review />;
  if (route === '/maintenance') content = <Maintenance role={role} />;
  if (role === 'tenant' && route === '/maintenance/new')
    content = <ReportMaintenance />;
  const baseline = route.match(/^\/baseline(?:\/([^/]+))?$/);
  const tourUnit = route.match(/^\/tour\/[^/]+\/([^/]+)$/)?.[1];
  if (tourUnit && role === 'landlord') content = <Baseline initialUnit={tourUnit} />;
  if (baseline && role === 'landlord')
    content = <Baseline initialUnit={baseline[1]} />;
  if (baseline?.[1] && role === 'tenant')
    content = <TenantBaseline unit={baseline[1]} />;
  const maintenanceRoute = route.match(
    /^\/maintenance\/([a-f0-9]{32})(\/professionals)?$/,
  );
  if (maintenanceRoute)
    content = (
      <MaintenanceDetail
        role={role}
        id={maintenanceRoute[1]}
        initialTab={maintenanceRoute[2] ? 'Find professionals' : undefined}
      />
    );
  const guidedId = route.match(/^\/inspection\/([a-f0-9]{32})$/)?.[1];
  if (role === 'tenant' && guidedId) content = <Guided id={guidedId} />;
  if (role === 'landlord' && guidedId)
    content = <Review id={guidedId} controls />;
  const submittedId = route.match(/^\/submitted\/([a-f0-9]{32})$/)?.[1];
  if (role === 'tenant' && submittedId)
    content = <Submitted id={submittedId} />;
  if (route === '/notifications') content = <Notifications role={role} />;
  const reviewId = route.match(/^\/review\/([a-f0-9]{32})$/)?.[1];
  if (role === 'landlord' && reviewId) content = <Review id={reviewId} />;
  if (route === '/documents') content = <Documents role={role} />;
  const reportId = route.match(/^\/documents\/report\/([a-f0-9]{32})$/)?.[1];
  if (reportId) content = <Report role={role} id={reportId} />;
  if (
    /^\/settings(?:\/(?:profile|security|privacy|help|notifications))?$/.test(
      route,
    ) ||
    (role === 'tenant' && /^\/(?:profile|security|privacy)$/.test(route))
  ) {
    content = <Settings role={role} route={route} />;
  }
  if (route === '/appointments') content = <Appointments role={role} />;
  if (route === '/history') content = <ConditionHistory role={role} />;
  if (
    !content &&
    !/^\/(?:appointments(?:\/|$)|availability(?:\/|$)|photo(?:\/|$))/.test(
      route,
    )
  )
    content = (
      <>
        <Title title="Page unavailable" />
        <Link button href={base}>
          Back to Home
        </Link>
      </>
    );
  const renderItem = (item: Item) => (
    <a
      key={item.path}
      className="dw-nav-item"
      href={base + item.path}
      aria-current={item.path === activePath ? 'page' : undefined}
    >
      <img src={item.icon} alt="" />
      <span>{item.label}</span>
      {item.path === '/notifications' && unread > 0 && (
        <span className="dw-unread-badge" aria-label={`${unread} unread`}>
          {unread}
        </span>
      )}
    </a>
  );

  if (needsOnboarding) {
    return (
      <Account path={path} onboarding onSignOut={() => action.run(signOut)}>
        <Feedback error={action.error} />
        <div className="dw-legacy dw-legacy-onboarding">
          <HousingReadyContext.Provider value={refreshHousing}>
            {fallback}
          </HousingReadyContext.Provider>
        </div>
      </Account>
    );
  }

  return (
    <div className="dw-shell">
      <a className="dw-skip" href="#desktop-content">
        Skip to content
      </a>
      <aside className="dw-sidebar">
        <span className="dw-brand">LeaseGuard</span>
        <div className="dw-account">
          <strong>{housing.value?.unitLabel || user?.name || roleName}</strong>
          <small>{roleName} workspace</small>
        </div>
        <nav aria-label="Workspace">{menus[role].map(renderItem)}</nav>
        <nav className="dw-nav-bottom" aria-label="Account">
          {secondary.map(renderItem)}
        </nav>
        <button
          className="dw-signout"
          disabled={action.busy}
          onClick={() => action.run(signOut)}
        >
          Sign out
        </button>
      </aside>
      <main className="dw-main" id="desktop-content" tabIndex={-1}>
        <div className="dw-bar">
          <span>
            {roleName} workspace / {active?.label || 'Home'}
          </span>
          <time dateTime={new Date().toISOString().slice(0, 7)}>
            {new Intl.DateTimeFormat(undefined, {
              month: 'long',
              year: 'numeric',
            }).format(new Date())}
          </time>
        </div>
        <Feedback error={action.error} />
        {content ? (
          <div className="dw-workspace" key={route}>
            {housing.value && !housing.error ? (
              content
            ) : (
              <LoadState {...housing} />
            )}
          </div>
        ) : (
          <div className="dw-legacy dw-legacy-flow">{fallback}</div>
        )}
      </main>
    </div>
  );
}

const loadLandlord = async () => {
  const value = await landlordApi.state();
  return { consented: value.consented, pending: false, unitLabel: '' };
};
const loadTenant = async () => {
  const value = await tenantApi.state();
  return {
    consented: value.consented,
    pending: Boolean(value.pendingInvite),
    unitLabel: value.unit ? `${value.unit.street} · ${value.unit.unit}` : '',
  };
};
