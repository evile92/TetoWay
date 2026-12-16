import { lazy, Suspense, useEffect, useState } from 'react';
import App from './App.tsx';

const AdminDashboard = lazy(() => import('./components/admin/AdminDashboard.tsx'));

function isAdminRoute(): boolean {
  if (typeof window === 'undefined') return false;
  return /^\/admin(?:\/|$)/.test(window.location.pathname);
}

function AdminLoadingFallback() {
  return (
    <div className="fixed inset-0 flex items-center justify-center bg-[#F2F7FA] dark:bg-[#05101C]">
      <div className="w-6 h-6 border-2 border-[#0155A6] dark:border-[#34D399] border-t-transparent rounded-full animate-spin" />
    </div>
  );
}

export function RootRouter() {
  const [adminRoute, setAdminRoute] = useState<boolean>(isAdminRoute);

  useEffect(() => {
    const handlePopState = () => {
      setAdminRoute(isAdminRoute());
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  if (adminRoute) {
    return (
      <Suspense fallback={<AdminLoadingFallback />}>
        <AdminDashboard />
      </Suspense>
    );
  }

  return <App />;
}
