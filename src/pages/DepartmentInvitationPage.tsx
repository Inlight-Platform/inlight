import React from 'react';
import { Navigate, useSearchParams } from 'react-router-dom';

// Keep previously sent invitation links working while using the group modal.
export default function DepartmentInvitationPage() {
  const [params] = useSearchParams();
  const slug = params.get('group');
  const token = params.get('invite') || localStorage.getItem('inlight_platform_invite_token');
  if (!slug) return <Navigate to="/people?section=groups" replace />;
  const destination = `/groups/${encodeURIComponent(slug)}`;
  return <Navigate to={token ? `${destination}?invite=${encodeURIComponent(token)}` : destination} replace />;
}
