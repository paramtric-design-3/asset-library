/** V2: the shared icons follow the Atelier set (20-unit grid, 1.5px stroke, round caps); the tool logos keep their 24-unit drawings.
 * Every icon is an outline with the same stroke width, set in CSS, so line weights match across the app.
 * Straight lines sit on half coordinates of the 24-unit grid, so a 1px line at 24px covers one whole pixel and stays sharp. */
const outlines={
 search:["0 0 20 20","M9 15.5a6.5 6.5 0 1 0 0-13 6.5 6.5 0 0 0 0 13z M13.8 13.8l3.7 3.7"],
 gear:["0 0 20 20","M10 12.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z M10 2.5v2 M10 15.5v2 M2.5 10h2 M15.5 10h2 M4.7 4.7l1.4 1.4 M13.9 13.9l1.4 1.4 M4.7 15.3l1.4-1.4 M13.9 6.1l1.4-1.4"],
 refresh:["0 0 20 20","M16.5 10a6.5 6.5 0 1 1-1.9-4.6 M16.5 3.5v3.5H13"],
 sliders:["0 0 20 20","M5 3v14 M10 3v14 M15 3v14 M3.5 7h3 M8.5 13h3 M13.5 8.5h3"],
 plus:["0 0 20 20","M10 17.5a7.5 7.5 0 1 0 0-15 7.5 7.5 0 0 0 0 15z M10 6.8v6.4 M6.8 10h6.4"],
 folder:["0 0 20 20","M2.5 5.5a1 1 0 0 1 1-1h4l1.5 2h7.5a1 1 0 0 1 1 1v8a1 1 0 0 1-1 1h-13a1 1 0 0 1-1-1z"],
 unlink:["0 0 24 24","M12.5 3.5a9 9 0 1 0 0 18a9 9 0 1 0 0-18zM10 10l5 5M15 10l-5 5"],
 remove:["0 0 24 24","M4 7.5h16M9.5 7.5v-3h5v3M6 7.5l1 12.5h10l1-12.5M10.5 11v5M13.5 11v5"],
 restore:["0 0 24 24","M4.5 12a7.5 7.5 0 1 0 2.2-5.3L4.5 9M4.5 4.5V9H9"],
 "source-folder":["0 0 38 38","M4.5 31h29V11H19l-4.5-5h-10z"],
 close:["0 0 20 20","M5 5l10 10 M15 5L5 15"],
 menu:["0 0 20 20","M3.5 5h13 M3.5 10h13 M3.5 15h13"],
 link:["0 0 24 24","M10 14a4 4 0 0 0 5.66 0l3-3a4 4 0 0 0-5.66-5.66l-1 1M14 10a4 4 0 0 0-5.66 0l-3 3a4 4 0 0 0 5.66 5.66l1-1"],
 check:["0 0 20 20","M4.5 10.5l3.5 3.5 7.5-8"],
 list:["0 0 20 20","M3.5 5h13 M3.5 10h13 M3.5 15h13"],
 more:["0 0 20 20","M4.5 10h.01 M10 10h.01 M15.5 10h.01"],
 alert:["0 0 24 24","M12.5 3.5a9 9 0 1 0 0 18a9 9 0 1 0 0-18zM12.5 8v5.5M12.5 16.5v.5"],
 info:["0 0 24 24","M12.5 3.5a9 9 0 1 0 0 18a9 9 0 1 0 0-18zM12.5 11.5v5.5M12.5 8v.5"],
 library:["0 0 20 20","M3.5 3.5h5v5h-5z M11.5 3.5h5v5h-5z M3.5 11.5h5v5h-5z M11.5 11.5h5v5h-5z"],
 // Placeholder logos for tools, by category and otherwise by file type.
 sun:["0 0 24 24","M12.5 8.5a4 4 0 1 0 0 8a4 4 0 1 0 0-8zM12.5 2.5v2.5M12.5 20v2.5M2.5 12.5H5M20 12.5h2.5M5.4 5.4l1.8 1.8M17.8 17.8l1.8 1.8M5.4 19.6l1.8-1.8M17.8 7.2l1.8-1.8"],
 layers:["0 0 20 20","M10 3l7 3.5-7 3.5-7-3.5z M3 10l7 3.5 7-3.5 M3 13.5L10 17l7-3.5"],
 buildings:["0 0 24 24","M2.5 20.5h20M4.5 20.5v-8h6v8M10.5 20.5v-15h9v15M13.5 8.5h3M13.5 11.5h3M13.5 14.5h3M7.5 15.5v.5"],
 eye:["0 0 24 24","M2.5 12.5c2.5-4 5.8-6 10-6s7.5 2 10 6c-2.5 4-5.8 6-10 6s-7.5-2-10-6zM12.5 9.5a3 3 0 1 0 0 6a3 3 0 1 0 0-6z"],
 script:["0 0 24 24","M5.5 2.5h9l4 4v15h-13zM14.5 2.5v4h4M10.5 11.5l-2.5 2.5 2.5 2.5M14.5 11.5l2.5 2.5-2.5 2.5"],
 trace:["0 0 24 24","M3.5 5.5h17v13h-17zM6.5 15.5c1.5-3 3-5 5-3.5s3.5 1 5-3.5"],
 sheet:["0 0 24 24","M4.5 3.5h15v17h-15zM7.5 8.5h9M7.5 12.5h9M7.5 16.5h5"],
 convert:["0 0 24 24","M3.5 3.5h9v12h-9zM11.5 8.5h9v12h-9zM6.5 18.5l-2 2 2 2M4.5 20.5h5"],
 // A CAD drawing: a sheet with a hatched section and a dimension line under it.
 drawing:["0 0 24 24","M5.5 2.5h9l4 4v15h-13zM14.5 2.5v4h4M8.5 9.5h7v6h-7zM8.5 13.5l4-4M11.5 15.5l4-4M8.5 18.5h7M8.5 17.5v2M15.5 17.5v2"],
 nodes:["0 0 24 24","M3.5 5.5h6v5h-6zM15.5 14.5h6v5h-6zM9.5 8h3v9h3"],
 "arrow-right":["0 0 20 20","M4 10h12 M11.5 5.5L16 10l-4.5 4.5"],
 "arrow-left":["0 0 20 20","M16 10H4 M8.5 5.5L4 10l4.5 4.5"],
 "chevron-down":["0 0 20 20","M5.5 8l4.5 4.5L14.5 8"],
 "chevron-right":["0 0 20 20","M8 5.5l4.5 4.5L8 14.5"],
 "download":["0 0 20 20","M10 3.5v9 M6 9l4 4 4-4 M4 16.5h12"],
 "cube":["0 0 20 20","M10 2.5l6.5 3.75v7.5L10 17.5l-6.5-3.75v-7.5z M3.5 6.25L10 10l6.5-3.75 M10 10v7.5"],
 "file":["0 0 20 20","M5 2.5h6.5L15 6v11.5H5z M11.5 2.5V6H15"],
} as const;

export type GlyphKind=keyof typeof outlines;

export function Glyph({kind}:{kind:GlyphKind}) {
 const [viewBox,d]=outlines[kind];
 return <svg className="glyph glyph-outline" aria-hidden="true" viewBox={viewBox}>
  <path vectorEffect="non-scaling-stroke" d={d}/>
 </svg>;
}
