'use client';

import { useEffect, Suspense } from 'react';
import { ApiRequestError, apiClient } from '@/lib/client/api';
import { supabase } from '@/lib/supabaseClient';

function redirectToAccessRequest(message: string, email?: string, code = 'ACCOUNT_NOT_PROVISIONED') {
  const query = new URLSearchParams({
    code,
    error: message,
  });

  if (email) query.set('email', email);

  window.location.replace(`/?${query.toString()}`);
}

function CallbackHandler() {
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const oauthError = params.get('error_description') || params.get('error');
    if (oauthError) {
      redirectToAccessRequest(
        oauthError.toLowerCase().includes('signup')
          ? 'This Google account is not set up yet. Send an access request and an admin can review it.'
          : oauthError,
      );
      return;
    }

    // Supabase v2 automatically exchanges the OAuth code from the URL
    // (detectSessionInUrl: true is the default). We just listen for the
    // resulting SIGNED_IN event and redirect based on the user's role.
    const { data: { subscription } } = supabase.auth.onAuthStateChange(
      async (event, session) => {
        if ((event === 'SIGNED_IN' || event === 'INITIAL_SESSION') && session) {
          subscription.unsubscribe();
          try {
            const auth = await apiClient.get<{ role: string | null }>('/api/v1/auth/me');
            window.location.replace(auth.role === 'admin' ? '/admin' : '/dashboard');
          } catch (caught) {
            const message = caught instanceof Error ? caught.message : 'Your account could not be opened.';
            const code = caught instanceof ApiRequestError ? caught.code : 'ACCOUNT_NOT_PROVISIONED';
            const email = session.user.email ?? '';
            redirectToAccessRequest(message, email, code);
          }
        }

        // If we get SIGNED_OUT or TOKEN_REFRESHED without a session, go to login
        if ((event === 'SIGNED_OUT') || (event === 'INITIAL_SESSION' && !session)) {
          subscription.unsubscribe();
          window.location.replace('/');
        }
      }
    );

    return () => subscription.unsubscribe();
  }, []);

  return (
    <div className="h-screen flex items-center justify-center bg-gray-50">
      <div className="flex flex-col items-center gap-3">
        <div className="w-5 h-5 border-2 border-gray-900 border-t-transparent rounded-full animate-spin" />
        <p className="text-xs text-gray-400">Signing you in…</p>
      </div>
    </div>
  );
}

export default function AuthCallbackPage() {
  return (
    <Suspense fallback={
      <div className="h-screen flex items-center justify-center bg-gray-50">
        <div className="w-5 h-5 border-2 border-gray-900 border-t-transparent rounded-full animate-spin" />
      </div>
    }>
      <CallbackHandler />
    </Suspense>
  );
}
