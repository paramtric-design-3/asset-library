import type {ReactNode} from 'react';

/** The page header of the app shell (Atelier PageHeader): a small eyebrow for the parent section,
 *  the title in the title style, and up to four icon buttons or one button on the right. */
export function PageHeader({eyebrow,title,children}:{eyebrow:string;title:ReactNode;children?:ReactNode}) {
 return <div className="page-head">
  <div className="catalogue-toolbar page-header">
   <div className="catalogue-heading"><span className="page-eyebrow">{eyebrow}</span><h1>{title}</h1></div>
   {children&&<div className="toolbar-actions">{children}</div>}
  </div>
 </div>;
}
