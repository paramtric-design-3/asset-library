/** Every icon is an outline with the same stroke width, set in CSS, so line weights match across the app.
 * Straight lines sit on half coordinates of the 24-unit grid, so a 1px line at 24px covers one whole pixel and stays sharp. */
const outlines={
 search:["0 0 24 24","M11 5a6 6 0 1 0 0 12a6 6 0 1 0 0-12zM15.5 15.5L20 20"],
 gear:["0 0 24 24","M18.80 10.34L21.07 10.44L21.07 13.56L18.80 13.66L17.98 15.63L19.51 17.31L17.31 19.51L15.63 17.98L13.66 18.80L13.56 21.07L10.44 21.07L10.34 18.80L8.37 17.98L6.69 19.51L4.49 17.31L6.02 15.63L5.20 13.66L2.93 13.56L2.93 10.44L5.20 10.34L6.02 8.37L4.49 6.69L6.69 4.49L8.37 6.02L10.34 5.20L10.44 2.93L13.56 2.93L13.66 5.20L15.63 6.02L17.31 4.49L19.51 6.69L17.98 8.37zM12 9a3 3 0 1 0 0 6a3 3 0 1 0 0-6z"],
 refresh:["0 0 24 24","M19.5 10.5a7.5 7.5 0 0 0-13.6-3.3L4.5 9.5M4.5 4.5v5h5M4.5 13.5a7.5 7.5 0 0 0 13.6 3.3l1.4-1.8M19.5 19.5v-5h-5"],
 sliders:["0 0 24 24","M6.5 4v5M6.5 13v7M12.5 4v9M12.5 17v3M18.5 4v3M18.5 11v9M6.5 9a2 2 0 1 0 0 4a2 2 0 1 0 0-4zM12.5 13a2 2 0 1 0 0 4a2 2 0 1 0 0-4zM18.5 7a2 2 0 1 0 0 4a2 2 0 1 0 0-4z"],
 plus:["0 0 24 24","M12.5 3.5a9 9 0 1 0 0 18a9 9 0 1 0 0-18zM12.5 8.5v8M8.5 12.5h8"],
 folder:["0 0 24 24","M3.5 19.5h17v-12h-8.5L9.5 4.5h-6z"],
 unlink:["0 0 24 24","M12.5 3.5a9 9 0 1 0 0 18a9 9 0 1 0 0-18zM10 10l5 5M15 10l-5 5"],
 remove:["0 0 24 24","M4 7.5h16M9.5 7.5v-3h5v3M6 7.5l1 12.5h10l1-12.5M10.5 11v5M13.5 11v5"],
 restore:["0 0 24 24","M4.5 12a7.5 7.5 0 1 0 2.2-5.3L4.5 9M4.5 4.5V9H9"],
 "source-folder":["0 0 38 38","M4.5 31h29V11H19l-4.5-5h-10z"],
 close:["0 0 24 24","M6 6l12 12M18 6 6 18"],
 menu:["0 0 24 24","M4 6.5h16M4 12.5h16M4 18.5h16"],
 link:["0 0 24 24","M10 14a4 4 0 0 0 5.66 0l3-3a4 4 0 0 0-5.66-5.66l-1 1M14 10a4 4 0 0 0-5.66 0l-3 3a4 4 0 0 0 5.66 5.66l1-1"],
 check:["0 0 24 24","M5 12.5l4.5 4.5L19 7.5"],
 list:["0 0 24 24","M4 6.5h16M4 12.5h16M4 18.5h16"],
 more:["0 0 24 24","M4.5 12.5a1.25 1.25 0 1 0 2.5 0a1.25 1.25 0 1 0-2.5 0zM11.25 12.5a1.25 1.25 0 1 0 2.5 0a1.25 1.25 0 1 0-2.5 0zM18 12.5a1.25 1.25 0 1 0 2.5 0a1.25 1.25 0 1 0-2.5 0z"],
 alert:["0 0 24 24","M12.5 3.5a9 9 0 1 0 0 18a9 9 0 1 0 0-18zM12.5 8v5.5M12.5 16.5v.5"],
 info:["0 0 24 24","M12.5 3.5a9 9 0 1 0 0 18a9 9 0 1 0 0-18zM12.5 11.5v5.5M12.5 8v.5"],
 library:["0 0 24 24","M4.5 4.5h6v6h-6zM13.5 4.5h6v6h-6zM4.5 13.5h6v6h-6zM13.5 13.5h6v6h-6z"],
} as const;

export function Glyph({kind}:{kind:keyof typeof outlines}) {
 const [viewBox,d]=outlines[kind];
 return <svg className="glyph glyph-outline" aria-hidden="true" viewBox={viewBox}>
  <path vectorEffect="non-scaling-stroke" d={d}/>
 </svg>;
}
