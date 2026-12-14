import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { NavLink, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../../auth/AuthProvider';
import { InstitutionBrand } from '../../components/InstitutionBrand';
import { Icon } from '../../components/ui/Icon';

interface NavItem {
  label: string;
  to: string;
  end?: boolean;
  visible: boolean;
}

const pageTitles: Array<{ match: (pathname: string) => boolean; title: string }> = [
  { match: (pathname) => pathname === '/app', title: 'Inicio' },
  { match: (pathname) => pathname.startsWith('/app/audit'), title: 'Auditoría' },
  { match: (pathname) => pathname.startsWith('/app/users'), title: 'Usuarios' },
  { match: (pathname) => pathname.startsWith('/app/surveys'), title: 'Encuestas' },
  { match: (pathname) => pathname.startsWith('/app/survey-assignments'), title: 'Asignaciones' },
  { match: (pathname) => pathname.startsWith('/app/academic'), title: 'Estructura académica' },
  { match: (pathname) => pathname.startsWith('/app/results'), title: 'Resultados' },
  { match: (pathname) => pathname.startsWith('/app/sessions'), title: 'Sesiones' }
];

export function AppShell({ children }: { children?: ReactNode }) {
  const auth = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [isDrawerOpen, setIsDrawerOpen] = useState(false);
  const [isCompact, setIsCompact] = useState(() => window.matchMedia('(max-width: 819px)').matches);
  const menuButton = useRef<HTMLButtonElement>(null);
  const closeButton = useRef<HTMLButtonElement>(null);
  const mainContent = useRef<HTMLElement>(null);
  const drawerActive = isCompact && isDrawerOpen;
  const user = auth.user;
  const fullName = user ? `${user.firstName} ${user.lastName}` : '';
  const pageTitle = pageTitles.find((item) => item.match(location.pathname))?.title ?? 'Panel';

  const canReadTemplates = auth.hasPermission('surveys.templates.read') || auth.hasPermission('surveys.templates.manage');
  const canReadCatalog = auth.hasPermission('academic.catalog.read') || auth.hasPermission('academic.catalog.manage');
  const canManageSessions = auth.hasPermission('surveys.sessions.manage');

  const navItems = useMemo<NavItem[]>(
    () => [
      {
        label: 'Inicio',
        to: '/app',
        end: true,
        visible: true
      },
      {
        label: 'Unidades académicas',
        to: '/app/academic/units',
        visible: canReadCatalog
      },
      {
        label: 'Ciclos lectivos',
        to: '/app/academic/cycles',
        visible: auth.hasPermission('academic.catalog.manage')
      },
      {
        label: 'Plantillas de encuestas',
        to: '/app/surveys',
        visible: canReadTemplates
      },
      {
        label: 'Usuarios',
        to: '/app/users',
        visible: auth.hasPermission('identity.users.read')
      },
      {
        label: 'Auditoría',
        to: '/app/audit',
        visible: auth.hasPermission('audit.read')
      },
      {
        label: 'Sesiones',
        to: '/app/sessions',
        visible: canManageSessions
      }
    ],
    [auth, canManageSessions, canReadCatalog, canReadTemplates]
  );

  useEffect(() => {
    const query = window.matchMedia('(max-width: 819px)');
    function updateViewport() {
      setIsCompact(query.matches);
      if (!query.matches) setIsDrawerOpen(false);
    }
    query.addEventListener('change', updateViewport);
    return () => query.removeEventListener('change', updateViewport);
  }, []);

  useEffect(() => {
    setIsDrawerOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    if (!drawerActive) return;

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const focusFrame = requestAnimationFrame(() => closeButton.current?.focus({ preventScroll: true }));

    return () => {
      cancelAnimationFrame(focusFrame);
      document.body.style.overflow = previousOverflow;
    };
  }, [drawerActive]);

  function closeDrawer() {
    setIsDrawerOpen(false);
    requestAnimationFrame(() => menuButton.current?.focus());
  }

  function handleDrawerKeys(event: KeyboardEvent<HTMLElement>) {
    if (!drawerActive) return;
    if (event.key === 'Escape') {
      event.preventDefault();
      closeDrawer();
    } else if (event.key === 'Tab') {
      const controls = event.currentTarget.querySelectorAll<HTMLElement>('button:not(:disabled), a[href]');
      const first = controls[0];
      const last = controls[controls.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last?.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first?.focus();
      }
    }
  }

  function handleNavClick() {
    if (drawerActive) {
      setIsDrawerOpen(false);
      requestAnimationFrame(() => mainContent.current?.focus());
    }
  }

  function handleLogout() {
    auth.logout();
    navigate('/login', { replace: true });
  }

  return (
    <div className="private-shell">
      <a className="primary-link-button skip-navigation" href="#main-content" inert={drawerActive}>Saltar al contenido</a>
      <button
        className="mobile-overlay"
        aria-label="Cerrar navegación"
        hidden={!drawerActive}
        onClick={closeDrawer}
        tabIndex={-1}
        type="button"
      />
      <aside
        aria-label={drawerActive ? 'Menú principal' : undefined}
        aria-modal={drawerActive || undefined}
        className={`app-sidebar ${drawerActive ? 'app-sidebar--open' : ''}`}
        id="app-sidebar"
        inert={isCompact && !drawerActive}
        onKeyDown={handleDrawerKeys}
        role={drawerActive ? 'dialog' : undefined}
      >
        <div className="brand-block">
          <InstitutionBrand compact subtitle="Encuestas Académicas" />
          <button ref={closeButton} aria-label="Cerrar menú" className="icon-button app-sidebar__close" onClick={closeDrawer} type="button">
            <Icon name="close" />
          </button>
        </div>

        <nav className="app-nav" aria-label="Navegación privada">
          {navItems.some((item) => item.visible) ? (
            <div className="nav-section">
              <p>Módulos</p>
              {navItems
                .filter((item) => item.visible)
                .map((item) => (
                  <NavLink end={item.end} key={item.to} onClick={handleNavClick} to={item.to}>
                    {item.label}
                  </NavLink>
                ))}
            </div>
          ) : null}
        </nav>

        <div className="user-summary">
          <div className="avatar-token" aria-hidden="true">
            {user ? getUserInitials(user.firstName, user.lastName, user.email) : 'U'}
          </div>
          <div>
            <strong>{fullName}</strong>
            <span>{user?.email}</span>
            <span>{formatRoles(user?.roles ?? [])}</span>
          </div>
          <button className="secondary-button" onClick={handleLogout} type="button">
            Cerrar sesión
          </button>
        </div>
      </aside>

      <main ref={mainContent} className="app-main" id="main-content" inert={drawerActive} tabIndex={-1}>
        <header className="app-topbar">
          <button
            ref={menuButton}
            aria-controls="app-sidebar"
            aria-expanded={drawerActive}
            className="menu-button"
            onClick={() => setIsDrawerOpen(true)}
            type="button"
          >
            <Icon name="menu" /> Menú
          </button>
          <div>
            <p className="eyebrow">Panel de gestión</p>
            <h1>{pageTitle}</h1>
          </div>
        </header>

        {children}
      </main>
    </div>
  );
}

function formatRoles(roles: string[]): string {
  if (roles.length === 0) {
    return 'Sin roles asignados';
  }

  const labels: Record<string, string> = {
    administrator: 'Administrador',
    surveyor: 'Encuestadora',
    dean: 'Decana',
    career_director: 'Director/a de carrera'
  };

  return roles.map((role) => labels[role] ?? role).join(', ');
}

function getUserInitials(firstName: string, lastName: string, email: string): string {
  const first = firstName.trim()[0];
  const last = lastName.trim()[0];
  return `${first ?? email[0] ?? 'U'}${last ?? ''}`.toUpperCase();
}
