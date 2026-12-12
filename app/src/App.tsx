import type { ReactElement } from 'react';
import { Shell } from './components/Shell';
import { useRoute, type Route } from './router';
import { Objects } from './pages/Objects';
import { ObjectDetail } from './pages/ObjectDetail';
import { Project } from './pages/Project';
import { Settings } from './pages/Settings';
import { Tools } from './pages/Tools';
import { Reader } from './pages/Reader';
import { Editor } from './pages/Editor';
import { SiteAnalysis } from './pages/SiteAnalysis';

const PAGES: Record<Route, () => ReactElement> = {
  objects: Objects,
  object: ObjectDetail,
  project: Project,
  settings: Settings,
  tools: Tools,
  reader: Reader,
  editor: Editor,
  site: SiteAnalysis,
};

const TITLES: Record<Route, string> = {
  objects: '3D objecten', object: 'Aspen Armchair AS10S', project: 'Woning Bloemendaal',
  settings: 'Instellingen', tools: 'Tools', reader: 'Lezen', editor: 'Bewerken', site: 'Site-analyse',
};

export function App() {
  const route = useRoute();
  const Page = PAGES[route];
  document.title = TITLES[route] + ' · Asset Manager';
  return (
    <Shell route={route} fixed={route === 'reader' || route === 'editor' || route === 'site'}>
      <Page />
    </Shell>
  );
}
