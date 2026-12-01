'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/context/auth-context';
import { homeFor, type UserRole } from '@/lib/auth';

interface AuthGuardProps {
  children: React.ReactNode;
  requiredRole?: UserRole;
}

// requiredRole 'admin': admins only. 'supervisor': admins and supervisors.
// 'staff': anyone signed in.
export function AuthGuard({ children, requiredRole = 'admin' }: AuthGuardProps) {
  const { user, profile, loading } = useAuth();
  const router = useRouter();
  const role = profile?.role;
  const allowed = requiredRole === 'staff' || role === 'admin' || (requiredRole === 'supervisor' && role === 'supervisor');

  useEffect(() => {
    if (loading) return;
    if (!user) {
      router.replace('/login');
      return;
    }
    if (profile && !allowed) router.replace(homeFor(role));
  }, [loading, user, profile, requiredRole]);

  if (loading) {
    return (
      <div className="min-h-screen bg-gray-950 flex items-center justify-center">
        <div className="h-8 w-8 rounded-full border-2 border-indigo-500 border-t-transparent animate-spin" />
      </div>
    );
  }

  if (!user) return null;
  if (!allowed) return null;

  return <>{children}</>;
}
