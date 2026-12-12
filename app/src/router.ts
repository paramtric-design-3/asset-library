import { useEffect, useState } from 'react';

/** Hash routes, so the build works from a file, a web server and the Tauri window alike. */
export const routes = {
  objects: '#/objecten',
  object: '#/objecten/aspen-armchair',
  project: '#/projecten/woning-bloemendaal',
  settings: '#/instellingen',
  tools: '#/tools',
  site: '#/tools/site-analyse',
  reader: '#/lezen',
  editor: '#/bewerken',
} as const;

export type Route = keyof typeof routes;

export function routeFromHash(hash: string): Route {
  const found = (Object.keys(routes) as Route[]).find((r) => routes[r] === hash);
  return found || 'objects';
}

export function useRoute(): Route {
  const [route, setRoute] = useState<Route>(() => routeFromHash(window.location.hash));
  useEffect(() => {
    const onHash = () => { setRoute(routeFromHash(window.location.hash)); window.scrollTo(0, 0); };
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);
  return route;
}
