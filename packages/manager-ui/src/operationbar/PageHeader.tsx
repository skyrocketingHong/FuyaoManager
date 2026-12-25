import { createContext, useCallback, useContext, useId, useLayoutEffect, useMemo, useState, type ReactNode } from "react";
import { mergePageHeaderRecords, type PageHeaderContent } from "./model";
type Registration = { scope: string; publish: (owner: string, scope: string, value: PageHeaderContent) => () => void };
const RegistrationContext = createContext<Registration | null>(null);
const ContentContext = createContext<PageHeaderContent | undefined>(undefined);

export function PageHeaderProvider({ scope, children }: { scope: string; children: ReactNode }) {
  const [records, setRecords] = useState(new Map<string, { scope: string; value: PageHeaderContent }>());
  const publish = useCallback((owner: string, expectedScope: string, value: PageHeaderContent) => {
    setRecords((current) => new Map(current).set(owner, { scope: expectedScope, value }));
    return () => setRecords((current) => {
      if (current.get(owner)?.scope !== expectedScope) return current;
      const next = new Map(current); next.delete(owner); return next;
    });
  }, []);
  const registration = useMemo(() => ({ scope, publish }), [scope, publish]);
  const value = mergePageHeaderRecords(records, scope);
  return <RegistrationContext.Provider value={registration}><ContentContext.Provider value={value}>
    {children}
  </ContentContext.Provider></RegistrationContext.Provider>;
}

export function usePageHeader(value: PageHeaderContent, enabled = true) {
  const registration = useContext(RegistrationContext), owner = useId();
  useLayoutEffect(() => enabled ? registration?.publish(owner, registration.scope, value) : undefined,
    [registration, owner, enabled, value.version, value.versionSource?.kind, value.versionSource?.id, value.versionSource?.title,
      value.versionSource?.route, value.versionSource?.builtin, value.controlsPaused, value.activityKey, value.connectionDeviceId, value.title, value.breadcrumbs, value.content, value.actions, value.driverControls]);
  return !!registration;
}
export function usePageHeaderContent() { return useContext(ContentContext); }
