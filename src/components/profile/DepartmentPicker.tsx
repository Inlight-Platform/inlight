import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Check, Plus } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Command, CommandGroup, CommandInput, CommandItem, CommandList } from '@/components/ui/command';

export type DepartmentOption = { id: string; name: string; tag: string; schoolId: string; icon?: string | null };
type School = { id: string; name: string; school_key: string };

export const badgeMatchesDepartment = (badge: string, department: DepartmentOption) => {
  const normalized = badge.toLowerCase();
  const tag = department.tag.toLowerCase();
  return normalized === tag || (normalized === 'pd' && tag === 'p&d');
};

export const useDepartmentCatalog = () => useQuery({
  queryKey: ['department-picker-catalog'],
  queryFn: async () => {
    const [schoolsResult, departmentsResult] = await Promise.all([
      supabase.from('schools').select('id, name, school_key'),
      supabase.from('studios_browse').select('id, name, badge_tag, school_id, icon'),
    ]);
    if (schoolsResult.error) throw schoolsResult.error;
    if (departmentsResult.error) throw departmentsResult.error;
    const schools = schoolsResult.data as School[];
    const rows = departmentsResult.data ?? [];
    if (rows.some((row) => !row.id || !row.name || !row.badge_tag || !row.school_id || !schools.some((school) => school.id === row.school_id))) {
      throw new Error('The department catalog is incomplete.');
    }
    const departments: DepartmentOption[] = rows.map((row) => ({
      id: row.id!, name: row.name!, tag: row.badge_tag!, schoolId: row.school_id!, icon: row.icon,
    }));
    const order = ['nyu', 'pratt', 'new-school'];
    schools.sort((a, b) => {
      const ai = order.indexOf(a.school_key);
      const bi = order.indexOf(b.school_key);
      return (ai < 0 ? order.length : ai) - (bi < 0 ? order.length : bi) || a.name.localeCompare(b.name);
    });
    departments.sort((a, b) => a.name.localeCompare(b.name));
    return { schools, departments };
  },
});

export const toggleDepartmentBadge = (badges: string[], department: DepartmentOption) =>
  badges.some((badge) => badgeMatchesDepartment(badge, department))
    ? badges.filter((badge) => !badgeMatchesDepartment(badge, department))
    : [...badges, department.tag];

type DepartmentPickerProps = {
  badges: string[];
  onChange: (badges: string[]) => void;
  disabled?: boolean;
  onRequest?: () => void;
  portalContainer?: HTMLElement | null;
};

export const DepartmentPicker: React.FC<DepartmentPickerProps> = ({ badges, onChange, disabled, onRequest, portalContainer }) => {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState('');
  const catalog = useDepartmentCatalog();
  const searchTerm = search.trim().toLowerCase();
  const groups = (catalog.data?.schools ?? []).map((school) => ({
    school,
    departments: (catalog.data?.departments ?? []).filter((department) =>
      department.schoolId === school.id && (!searchTerm || school.name.toLowerCase().includes(searchTerm) || department.name.toLowerCase().includes(searchTerm)),
    ),
  })).filter((group) => group.departments.length > 0);

  return (
    <Popover open={open} onOpenChange={(next) => { setOpen(next); if (!next) setSearch(''); }}>
      <PopoverTrigger asChild>
        <Button type="button" variant="outline" size="sm" disabled={disabled}>
          <Plus className="mr-1 h-3 w-3" /> Affiliation
        </Button>
      </PopoverTrigger>
      <PopoverContent portalContainer={portalContainer} align="start" className="w-80 max-w-[calc(100vw-2rem)] p-0 bg-popover border border-border z-50">
        {catalog.isLoading ? (
          <p className="p-4 text-sm text-muted-foreground" role="status">Loading departments…</p>
        ) : catalog.isError ? (
          <div className="space-y-2 p-4" role="alert">
            <p className="text-sm">Departments could not be loaded.</p>
            <Button type="button" variant="outline" size="sm" onClick={() => void catalog.refetch()}>Retry</Button>
          </div>
        ) : !catalog.data?.departments.length ? (
          <p className="p-4 text-sm text-muted-foreground">No departments are available yet.</p>
        ) : (
          <Command shouldFilter={false}>
            <CommandInput placeholder="Search departments or schools..." value={search} onValueChange={setSearch} />
            <CommandList className="max-h-64">
              {groups.length === 0 ? <p className="p-4 text-center text-sm text-muted-foreground">No departments found.</p> : groups.map(({ school, departments }) => (
                <CommandGroup key={school.id} heading={school.name}>
                  {departments.map((department) => {
                    const selected = badges.some((badge) => badgeMatchesDepartment(badge, department));
                    return (
                      <CommandItem key={department.id} value={department.id} disabled={disabled} onSelect={() => onChange(toggleDepartmentBadge(badges, department))}>
                        <Check className={`mr-2 h-4 w-4 shrink-0 ${selected ? 'opacity-100' : 'opacity-0'}`} aria-hidden="true" />
                        <span>{department.name}</span><span className="sr-only">{selected ? ' selected' : ' not selected'}</span>
                      </CommandItem>
                    );
                  })}
                </CommandGroup>
              ))}
            </CommandList>
          </Command>
        )}
        {onRequest && <div className="border-t px-3 py-2"><button type="button" className="w-full text-left text-xs text-muted-foreground hover:text-foreground" onClick={() => { setOpen(false); onRequest(); }}>Is your affiliation not listed? Request to add it.</button></div>}
      </PopoverContent>
    </Popover>
  );
};
