import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import type { OpportunityBrowseDatabase } from '@/integrations/supabase/opportunityBrowseTypes';
import { useAuth } from '@/hooks/useAuth';

export interface OpenRole {
  roleId: string;
  roleName: string;
  projectId: string;
  projectTitle: string;
  projectDeadline: string | null;
  createdAt: string;
}

type PublicRoleRow =
  OpportunityBrowseDatabase['public']['Views']['project_roles_public_browse']['Row'];

const hasRequiredPublicRoleFields = (
  role: PublicRoleRow,
): role is PublicRoleRow & {
  role_name: string;
  project_id: string;
  project_title: string;
  created_at: string;
} =>
  role.role_name !== null &&
  role.project_id !== null &&
  role.project_title !== null &&
  role.created_at !== null;

export const useOpenRoles = () => {
  const { user } = useAuth();
  return useQuery({
    queryKey: ['open-roles-feed', user?.id],
    queryFn: async () => {
      if (!user) {
        const { data, error } = await supabase
          .from('project_roles_public_browse')
          .select('id, role_name, project_id, project_title, project_deadline, created_at')
          .order('created_at', { ascending: false });

        if (error) throw error;

        return (data || []).filter(hasRequiredPublicRoleFields).map((role) => ({
          roleId: role.id,
          roleName: role.role_name,
          projectId: role.project_id,
          projectTitle: role.project_title,
          projectDeadline: role.project_deadline,
          createdAt: role.created_at,
        }));
      }

      const { data: openRoles, error } = await supabase
        .from('project_roles')
        .select('id, role_name, project_id, created_at')
        .is('assigned_user_id', null)
        .order('created_at', { ascending: false });

      if (error) throw error;
      if (!openRoles?.length) return [];

      const projectIds = [...new Set(openRoles.map(r => r.project_id))];
      const { data: projects } = await supabase
        .from('projects_browse')
        .select('id, title, end_date')
        .in('id', projectIds);

      if (!projects?.length) return [];

      const projectMap = new Map(projects.map(p => [p.id, p]));

      return openRoles
        .filter(r => projectMap.has(r.project_id))
        .map(r => {
          const project = projectMap.get(r.project_id)!;
          return {
            roleId: r.id,
            roleName: r.role_name,
            projectId: r.project_id,
            projectTitle: project.title,
            projectDeadline: project.end_date,
            createdAt: r.created_at,
          } as OpenRole;
        });
    },
  });
};
