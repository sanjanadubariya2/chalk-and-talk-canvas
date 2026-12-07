/**
 * The Chalk-and-Talk Canvas feature catalogue: one list drives the board dock, the Toolbox (Feature Library),
 * the sidebar Toolbox tab and the feature inventory document (scripts/inventory.mjs).
 *
 * Status meanings:
 *   existing     represented in an earlier prototype round, kept (and in places improved)
 *   new          incorporated in this consolidated prototype, and interactive
 *   integration  needs a real backend or external service; the prototype shows an honest, non-fabricated state
 *   deferred     not in the prototype, for the stated reason
 * The inventory (tests/gen-inventory.mjs) reports these as the four ADR-021 categories; `integration`
 * entries are mapped to category 1, 2 or 3 by id there.
 */
export type FeatureStatus = 'existing' | 'new' | 'integration' | 'deferred';
export type CategoryId =
  | 'draw' | 'text' | 'shapes' | 'insert' | 'tools' | 'maths' | 'geometry' | 'science' | 'geography' | 'classroom' | 'media' | 'live'
  | 'pages' | 'share' | 'library' | 'ai' | 'appearance';

/** group: shown as a tab inside another dock tray (Maths, Geometry, Science and Geography live in Tools). */
export interface Category { id: CategoryId; label: string; blurb: string; inDock: boolean; group?: 'tools' }
export const CATEGORIES: Category[] = [
  { id: 'draw', label: 'Draw', blurb: 'Pen, highlighter, laser and eraser', inDock: true },
  { id: 'text', label: 'Text', blurb: 'Typed text, cursive, dictation, symbols and notes', inDock: true },
  { id: 'shapes', label: 'Shapes', blurb: '2D shapes, 3D solids, lines and arrows', inDock: true },
  { id: 'insert', label: 'Insert', blurb: 'Tables, diagrams, templates, stickers, files and games', inDock: true },
  { id: 'tools', label: 'Tools', blurb: 'Maths, geometry, science and geography', inDock: true },
  { id: 'maths', label: 'Maths', blurb: 'Calculators, solver, graphs, fractions, statistics', inDock: false, group: 'tools' },
  { id: 'geometry', label: 'Geometry', blurb: 'Instruments, measuring, triangles, area and volume, nets', inDock: false, group: 'tools' },
  { id: 'science', label: 'Science', blurb: 'Molecules, elements, planets, lab symbols, simulations', inDock: false, group: 'tools' },
  { id: 'geography', label: 'Geography', blurb: 'World map, globe and world clock', inDock: false, group: 'tools' },
  { id: 'classroom', label: 'Classroom', blurb: 'Timers, quiz, poll, wheel, pickers, spotlight', inDock: true },
  { id: 'media', label: 'Media & web', blurb: 'Worksheets, video, search, translate', inDock: true },
  { id: 'live', label: 'Live lesson', blurb: 'Meetings, recording, captions, document camera, present', inDock: true },
  { id: 'pages', label: 'Pages & workspace', blurb: 'Pages, backgrounds, split screen, zoom', inDock: false },
  { id: 'share', label: 'Share & export', blurb: 'Share, export, open and save boards', inDock: false },
  { id: 'library', label: 'Curriculum', blurb: 'Courses, lessons, notebooks, PDFs', inDock: false },
  { id: 'ai', label: 'AI & voice', blurb: 'Teaching Copilot and voice commands', inDock: false },
  { id: 'appearance', label: 'Appearance & access', blurb: 'Themes, languages, devices, offline', inDock: false },
];

/**
 * launch: how the board opens a feature.
 *   tool:<id>        selects a canvas tool          instrument:<id>  toggles an instrument on the page
 *   widget:<id>      opens a floating tool window   overlay:<id>     toggles a screen overlay
 *   dialog:<id>      opens a dialog                 sidebar:<tab>    opens the right sidebar on a tab
 *   action:<id>      runs a board action            shapes           opens the shape library
 *   route:<name>     opens an app screen            tray:<category>  opens a dock tray
 *   voice:<mode>     dictation, captions or the command bar
 * widget:<id>:<param> passes a parameter to the window (for example widget:builder:mindmap).
 */
export interface Feature {
  id: string; name: string; category: CategoryId; status: FeatureStatus;
  description: string;
  /** What a teacher uses it for, shown in the Toolbox. */
  example?: string;
  /** Why it needs an integration or is deferred, or what the prototype state shows. */
  note?: string;
  launch?: string;
  keywords?: string;
  /** Where the capability idea came from. */
  source?: 'agreed' | 'huecanvas' | 'both';
}

export const FEATURES: Feature[] = [
  /* ---------------- Draw ---------------- */
  { id: 'pen', name: 'Pen', category: 'draw', status: 'existing', launch: 'tool:pen', source: 'agreed',
    description: 'Smooth freehand ink. Stylus pressure sets the width where the hardware reports it.', example: 'Write a worked example by hand.' },
  { id: 'highlighter', name: 'Highlighter', category: 'draw', status: 'existing', launch: 'tool:highlighter', source: 'agreed',
    description: 'Wide, translucent ink that never hides what is underneath.', example: 'Highlight the key step in a solution.' },
  { id: 'laser', name: 'Laser pointer', category: 'draw', status: 'new', launch: 'tool:laser', source: 'huecanvas',
    description: 'A glowing trail that fades after a second. Nothing is saved.', example: 'Point at parts of a diagram while explaining.' },
  { id: 'eraser', name: 'Eraser', category: 'draw', status: 'existing', launch: 'tool:eraser', source: 'agreed',
    description: 'Removes whole strokes and items it touches. Undo brings them back.' },
  { id: 'clear', name: 'Clear page', category: 'draw', status: 'new', launch: 'action:clear', source: 'huecanvas',
    description: 'Removes everything on the page in one step, with undo.' },
  { id: 'select', name: 'Select, move, resize, rotate', category: 'draw', status: 'new', launch: 'tool:select', source: 'agreed',
    description: 'Select items, drag to move, use the corner handles to resize and the round handle to rotate. Delete, duplicate, arrange.', keywords: 'transform handles' },
  { id: 'undo', name: 'Undo and redo', category: 'draw', status: 'existing', source: 'agreed', description: 'Ctrl Z and Ctrl Shift Z, or the buttons in the top bar.' },
  { id: 'stylus-only', name: 'Stylus-only drawing (palm rejection)', category: 'draw', status: 'existing', launch: 'route:settings', source: 'both',
    description: 'Fingers pan and pinch-zoom while only the pen draws.' },
  { id: 'find', name: 'Find on board', category: 'draw', status: 'new', launch: 'dialog:find', source: 'huecanvas',
    description: 'Search the typed text on every page and jump to it.' },
  { id: 'smart-shapes', name: 'Smart shape recognition', category: 'draw', status: 'deferred', source: 'huecanvas',
    description: 'Turn a wobbly hand-drawn circle into a neat one.', note: 'Needs a stroke-recognition model; it belongs in the canvas engine (Agent 2) after A2-T3.' },
  { id: 'handwriting-recognition', name: 'Handwriting to text', category: 'draw', status: 'deferred', source: 'huecanvas',
    description: 'Convert handwriting into typed text.', note: 'Needs a handwriting-recognition model or service, which is not in the agreed scope. Handwriting stays as ink; typed text covers print and cursive.' },

  /* ---------------- Text ---------------- */
  { id: 'text', name: 'Typed text', category: 'text', status: 'existing', launch: 'tool:text', source: 'agreed',
    description: 'Click to type. Enter finishes, Shift Enter adds a line. Select a text box to edit its style.' },
  { id: 'text-styles', name: 'Regular, Print and Cursive styles', category: 'text', status: 'existing', launch: 'tool:text', source: 'agreed',
    description: 'Regular is the default. Print (Playpen Sans) and joined Cursive (Playwrite GB J) are bundled, so they work offline.', example: 'Model joined handwriting for a spelling lesson.' },
  { id: 'text-format', name: 'Size, colour, alignment, bold, italic, underline', category: 'text', status: 'new', launch: 'tool:text', source: 'agreed',
    description: 'Formatting for typed text, from the text tray or the Properties tab.' },
  { id: 'symbols', name: 'Maths and science symbols', category: 'text', status: 'new', launch: 'tool:text', source: 'both',
    description: 'Insert √ π ± × ÷ ≤ ≥ ≠ ≈ ∞ ° ² ³ ½ θ Δ Σ → and more while typing.', keywords: 'equation special characters' },
  { id: 'note', name: 'Sticky notes', category: 'text', status: 'new', launch: 'tool:note', source: 'huecanvas',
    description: 'Coloured notes for ideas, questions and exit tickets.' },
  { id: 'equation', name: 'Equation editor (LaTeX)', category: 'text', status: 'deferred', source: 'both',
    description: 'Typeset fractions, roots and matrices.', note: 'Planned as the teaching-tools/math custom element (A4-T5). The symbol palette covers the basics in this prototype.' },

  /* ---------------- Shapes ---------------- */
  { id: 'lines', name: 'Lines and arrows', category: 'shapes', status: 'existing', launch: 'shapes', source: 'agreed',
    description: 'Straight lines, arrows and double-headed arrows.' },
  { id: 'shapes-2d', name: '2D shape library', category: 'shapes', status: 'new', launch: 'shapes', source: 'agreed',
    description: 'Square, rectangle, circle, ellipse, triangles (equilateral, isosceles, right, scalene), rhombus, parallelogram, trapezium, kite, semicircle, sector, star, heart and more, with search.' },
  { id: 'polygons', name: 'Regular polygons', category: 'shapes', status: 'new', launch: 'shapes', source: 'agreed',
    description: 'Pentagon to decagon, or any number of sides from 3 to 12.' },
  { id: 'shapes-3d', name: '3D shape library', category: 'shapes', status: 'new', launch: 'shapes', source: 'agreed',
    description: 'Cube, cuboid, sphere, hemisphere, cone, cylinder, square pyramid, tetrahedron, triangular and hexagonal prisms, octahedron. Drawn in classroom style with hidden edges dashed.' },
  { id: 'shape-style', name: 'Fill, outline and dashed styles', category: 'shapes', status: 'new', launch: 'sidebar:properties', source: 'huecanvas',
    description: 'Set outline colour, fill, line width and dashes from the Properties tab.' },
  { id: 'shape-transform', name: 'Resize, rotate and edit shapes', category: 'shapes', status: 'new', launch: 'tool:select', source: 'agreed',
    description: 'Every shape can be moved, resized and rotated; exact sizes and angles in Properties.' },
  { id: 'custom-shapes', name: 'Upload your own shapes and icons', category: 'shapes', status: 'deferred', source: 'huecanvas',
    description: 'Upload SVG or PNG icon packs.', note: 'Needs the asset upload API (A3-T4) and SVG sanitising; SVG uploads are not allowed in phase 1 (architecture §6).' },

  /* ---------------- Maths ---------------- */
  { id: 'ruler', name: 'Ruler (scale)', category: 'geometry', status: 'existing', launch: 'instrument:ruler', source: 'agreed',
    description: 'A centimetre ruler on the page. Ink started on its edge locks straight. Rotate with the round handle.' },
  { id: 'protractor', name: 'Protractor', category: 'geometry', status: 'existing', launch: 'instrument:protractor', source: 'agreed',
    description: 'Drag the arm to measure or construct an angle; the reading is large enough for the back row.' },
  { id: 'set-square', name: 'Set square', category: 'geometry', status: 'new', launch: 'instrument:setsquare', source: 'both',
    description: '45° or 30°/60° set square. Both edges straighten ink for parallel and perpendicular lines.' },
  { id: 'compass', name: 'Compass', category: 'geometry', status: 'new', launch: 'instrument:compass', source: 'agreed',
    description: 'Set the radius with the pencil leg, then sweep the pencil to draw an arc or circle. The radius shows in cm.' },
  { id: 'measure', name: 'Measure distance', category: 'geometry', status: 'new', launch: 'tool:measure', source: 'agreed',
    description: 'Drag between two points to draw a dimension line labelled in centimetres.' },
  { id: 'number-line', name: 'Number line', category: 'maths', status: 'new', launch: 'widget:numberline', source: 'both',
    description: 'Set the range and steps (whole numbers, decimals or fractions), drop points and draw jumps, then place it on the board.', example: 'Show 3 + 4 as jumps from 3.' },
  { id: 'graph', name: 'Graph studio', category: 'maths', status: 'new', launch: 'widget:graph', source: 'both', keywords: 'graph plot function parabola slider roots turning point intersection',
    description: 'Plot up to two functions; any letter other than x becomes a slider. Roots, turning points, the y-intercept and intersections are found for you, and the graph goes on the board as editable ink.', example: 'Drag a, h and k in a(x − h)² + k to see transformations.' },
  { id: 'calculator', name: 'Calculator', category: 'maths', status: 'new', launch: 'widget:calculator', source: 'agreed',
    description: 'A large four-function calculator. Put the result on the board.' },
  { id: 'scientific', name: 'Scientific calculator', category: 'maths', status: 'new', launch: 'widget:scientific', source: 'agreed',
    description: 'Powers, roots, trigonometry in degrees or radians, logarithms, factorial, π and e. No eval: expressions are parsed.' },
  { id: 'solids-explorer', name: '3D solids explorer', category: 'geometry', status: 'new', launch: 'widget:solids', source: 'agreed',
    description: 'Rotate a solid in 3D, count faces, edges and vertices, see volume and surface area formulas.' },

  /* ---------------- Science ---------------- */
  { id: 'molecules', name: 'Molecule builder', category: 'science', status: 'new', launch: 'widget:molecules', source: 'both', keywords: 'molecule 3d structure smiles formula vsepr shape bond angle structural skeletal',
    description: 'Type a name, a molecular formula (C2H6O) or SMILES (CC(=O)O): the 3D model, displayed and skeletal formula, molar mass, shapes and bond angles (VSEPR) and functional groups are worked out.', example: 'Show why water is bent and carbon dioxide is linear.', note: 'From a molecular formula alone, one possible isomer is built and the window says so; SMILES picks an exact structure. Geometry is a VSEPR teaching model.' },
  { id: 'periodic', name: 'Periodic table', category: 'science', status: 'new', launch: 'widget:periodic', source: 'huecanvas',
    description: 'All 118 elements by group and period. Tap one for its details and add an element tile to the board.' },
  { id: 'solar', name: 'Solar system', category: 'science', status: 'new', launch: 'widget:solar', source: 'agreed',
    description: 'Planets orbiting the Sun (not to scale, as labelled). Tap a planet for facts, or open it in 3D.' },
  { id: 'planet-3d', name: '3D planet views', category: 'science', status: 'new', launch: 'widget:planet', source: 'agreed',
    description: 'Rotate Mercury to Neptune and the Moon in 3D. Earth uses real coastlines; other textures are stylised and labelled as such.' },
  { id: 'simulations', name: 'Third-party simulations (PhET and others)', category: 'science', status: 'deferred', source: 'huecanvas',
    description: 'Large libraries of ready-made simulations.', note: 'Needs licensing review and an embed integration. Built-in pendulum and projectile simulations are available now.' },

  /* ---------------- Geography ---------------- */
  { id: 'world-map', name: 'World map', category: 'geography', status: 'new', launch: 'widget:worldmap', source: 'agreed',
    description: 'Interactive map with country names, the equator, tropics and a choice of projections. Place it on the board to annotate.' },
  { id: 'globe', name: '3D globe', category: 'geography', status: 'new', launch: 'widget:globe', source: 'agreed',
    description: 'Spin the Earth with country borders and tilt it to explain day, night and the seasons.' },

  /* ---------------- Classroom ---------------- */
  { id: 'timer', name: 'Timer', category: 'classroom', status: 'existing', launch: 'widget:timer', source: 'agreed',
    description: 'Countdown with presets, readable across the room, accurate from timestamps.' },
  { id: 'stopwatch', name: 'Stopwatch', category: 'classroom', status: 'new', launch: 'widget:stopwatch', source: 'agreed',
    description: 'Count up with laps for experiments and races.' },
  { id: 'dice', name: 'Dice and random numbers', category: 'classroom', status: 'new', launch: 'widget:dice', source: 'huecanvas',
    description: 'Roll one to four dice, or pick a random number in a range.', example: 'Generate numbers for a probability activity.' },
  { id: 'picker', name: 'Name picker and teams', category: 'classroom', status: 'new', launch: 'widget:picker', source: 'huecanvas',
    description: 'Type names for this lesson, pick one at random or split into teams. Names stay on this device and are not saved with the board.' },
  { id: 'points', name: 'Team points', category: 'classroom', status: 'new', launch: 'widget:points', source: 'huecanvas',
    description: 'A big scoreboard with +1 and −1 buttons for quizzes and games.' },
  { id: 'spotlight', name: 'Spotlight', category: 'classroom', status: 'new', launch: 'overlay:spotlight', source: 'huecanvas',
    description: 'Darken everything except a circle you move, to focus attention.' },
  { id: 'shade', name: 'Screen shade', category: 'classroom', status: 'new', launch: 'overlay:shade', source: 'huecanvas',
    description: 'Cover the board and pull the shade down to reveal it step by step.' },
  { id: 'attendance', name: 'Attendance', category: 'classroom', status: 'deferred', source: 'huecanvas',
    description: 'Taking attendance.', note: 'Out of scope by product constraint: Chalk-and-Talk is a teaching canvas, not a school-management system, and face recognition raises privacy issues.' },

  /* ---------------- Media & web ---------------- */
  { id: 'image', name: 'Picture from device', category: 'insert', status: 'new', launch: 'action:image', source: 'agreed',
    description: 'Pick a PNG, JPEG, WebP or GIF; it is placed on the page and can be resized, rotated and annotated. Kept in this browser only until uploads (A3-T4) exist.' },
  { id: 'worksheet', name: 'Worksheets and PDFs', category: 'media', status: 'existing', launch: 'sidebar:library', source: 'agreed',
    description: 'Open a PDF from the library, choose pages and insert them to write on.' },
  { id: 'youtube', name: 'YouTube video', category: 'media', status: 'integration', launch: 'widget:youtube', source: 'agreed',
    description: 'Paste a YouTube link to play it in a window next to the board.', note: 'Plays through YouTube\'s embed player, which needs network access and a content-security policy that allows it. Hosted previews may block it, and then the window says so; "Open on YouTube" always works.' },
  { id: 'search', name: 'Google search', category: 'media', status: 'integration', launch: 'widget:search', source: 'agreed',
    description: 'Search the web or images for the topic you are teaching.', note: 'Opens Google in a new tab. Results inside the board would need a search API agreement.' },
  { id: 'translate', name: 'Translate', category: 'media', status: 'integration', launch: 'widget:translate', source: 'agreed',
    description: 'Translate selected text or a phrase into another language.', note: 'In-board translation needs a translation service (not connected). The prototype hands the text to Google Translate in a new tab instead.' },
  { id: 'web-page', name: 'Web page on the board', category: 'media', status: 'deferred', source: 'huecanvas',
    description: 'Embed any web page.', note: 'Most sites forbid embedding (X-Frame-Options); needs a browser-pane approach. Search and YouTube cover the agreed cases.' },
  { id: 'office-files', name: 'Word, Excel and PowerPoint files', category: 'insert', status: 'deferred', source: 'huecanvas',
    description: 'Insert Office documents.', note: 'Needs a document conversion service. What works today: save the file as PDF from Office, then use Insert, Files, PDF. CSV tables import directly.' },

  /* ---------------- Live lesson ---------------- */
  { id: 'meeting', name: 'Join a meeting', category: 'live', status: 'integration', launch: 'dialog:meeting', source: 'agreed',
    description: 'Paste a Zoom, Google Meet, Teams or Webex link and join it in a new tab, then share this board window.', note: 'Calls inside Chalk-and-Talk would need a meeting provider integration; the prototype opens the provider\'s own page.' },
  { id: 'record', name: 'Screen recording', category: 'live', status: 'new', launch: 'widget:record', source: 'agreed',
    description: 'Record the lesson (screen or this tab) with the browser\'s screen capture, then play it back and save it.', note: 'Uses the browser\'s own screen-capture permission. Some embedded previews do not allow it, and the window explains that.' },
  { id: 'doccam', name: 'Document camera', category: 'live', status: 'new', launch: 'widget:doccam', source: 'huecanvas',
    description: 'Show a camera feed (for example a visualiser) and capture a still onto the board.', note: 'Needs camera permission; the window explains when it is not available.' },
  { id: 'present', name: 'Present (Teach mode)', category: 'live', status: 'existing', launch: 'action:present', source: 'agreed',
    description: 'Hide everything except pen, highlighter, eraser and big page arrows.' },
  { id: 'remote', name: 'Phone as a remote', category: 'live', status: 'deferred', source: 'huecanvas',
    description: 'Move pages from a phone.', note: 'Needs device pairing through the backend; not agreed for phase 1.' },

  /* ---------------- Pages & workspace ---------------- */
  { id: 'pages', name: 'Multiple pages', category: 'pages', status: 'existing', launch: 'action:pages', source: 'agreed',
    description: 'Add pages, move between them with [ and ], see thumbnails.' },
  { id: 'page-manage', name: 'Duplicate, delete, rename and reorder pages', category: 'pages', status: 'new', launch: 'action:pages', source: 'agreed',
    description: 'From the page list, with undo.' },
  { id: 'backgrounds', name: 'Paper, Graphite and Chalkboard backgrounds', category: 'pages', status: 'existing', launch: 'sidebar:properties', source: 'agreed',
    description: 'Per page, independent of the app theme. Existing ink keeps its colour.' },
  { id: 'patterns', name: 'Plain, Dots, Grid, Lines and Staff patterns', category: 'pages', status: 'existing', launch: 'sidebar:properties', source: 'agreed',
    description: 'Apply to this page or every page.' },
  { id: 'split', name: 'Split screen', category: 'pages', status: 'new', launch: 'action:split', source: 'both',
    description: 'Two canvases side by side: another page of this board or any other board, each with its own zoom.', example: 'Keep the worksheet on the right while working on the left.' },
  { id: 'zoom', name: 'Zoom, pan and fit', category: 'pages', status: 'existing', source: 'agreed',
    description: 'Pinch, Ctrl + wheel, the zoom buttons, or Fit.' },
  { id: 'templates', name: 'Board templates', category: 'pages', status: 'existing', launch: 'route:home', source: 'both',
    description: 'Start from Paper, Squared, Dot grid, Lined, Music staff, Graphite or Chalkboard.' },

  /* ---------------- Share & export ---------------- */
  { id: 'export-image', name: 'Export page as PNG or SVG', category: 'share', status: 'new', launch: 'dialog:share', source: 'both',
    description: 'A picture of the current page, generated in the browser.' },
  { id: 'board-file', name: 'Save and open a board file', category: 'share', status: 'new', launch: 'dialog:share', source: 'huecanvas',
    description: 'Save the whole board as a .board.json file and open it again on any device.' },
  { id: 'share-link', name: 'Share a link to the board', category: 'share', status: 'integration', launch: 'dialog:share', source: 'agreed',
    description: 'Send a view or copy link to colleagues or students.', note: 'The prototype has no backend, so the dialog states that no link is created. v1 sharing is planned (ADR-019: view links, Copy board, revocation); the backend shipped in A3-T9, and production says "Not available yet" until the share dialog (A1-T7) is merged.' },
  { id: 'export-pdf', name: 'Print or save as PDF', category: 'share', status: 'new', launch: 'action:print', source: 'both', keywords: 'pdf print parents handout export',
    description: 'Prints every page of the board on its own sheet with the board and page titles; choose "Save as PDF" in the print dialog to send it home to parents.', note: 'Uses the browser print dialog. A server-made PDF (for example for e-mail) needs the export pipeline.' },
  { id: 'versions', name: 'Version history', category: 'share', status: 'deferred', source: 'huecanvas',
    description: 'Restore an earlier version.', note: 'Board revisions are backlog item A3-T6 (backend).' },

  /* ---------------- Curriculum ---------------- */
  { id: 'notebook-search', name: 'Search notebooks while teaching', category: 'library', status: 'integration', launch: 'sidebar:library', source: 'agreed',
    description: 'Search lesson notebooks and worksheets from your storage and your institution\'s storage without leaving the board.', note: 'Searches fictional sample notebooks. Connecting teacher or institution storage needs the curriculum and storage APIs (A3-T5, A3-T4).' },
  { id: 'courses', name: 'Courses, units and lessons', category: 'library', status: 'existing', launch: 'route:library', source: 'agreed',
    description: 'Lesson plans with objectives, notes, linked boards and resources.' },
  { id: 'reader', name: 'PDF reader with page selection', category: 'library', status: 'existing', launch: 'route:library', source: 'agreed',
    description: 'Read a worksheet and insert pages 1-3, 5 onto a board.' },

  /* ---------------- AI ---------------- */
  { id: 'copilot', name: 'Teaching Copilot', category: 'ai', status: 'existing', launch: 'sidebar:copilot', source: 'agreed',
    description: 'In the right sidebar beside Properties, Toolbox and Library. Shows exactly what context is sent.' },
  { id: 'ai-suggestions', name: 'Contextual teaching suggestions', category: 'ai', status: 'new', launch: 'sidebar:copilot', source: 'agreed',
    description: 'Suggestions based on the page and lesson, for example practice questions on equivalent fractions.' },
  { id: 'ai-preview', name: 'Previewable proposals the teacher accepts', category: 'ai', status: 'existing', launch: 'sidebar:copilot', source: 'agreed',
    description: 'Nothing changes on the board until "Add to board"; it lands as one undo step.' },
  { id: 'ai-off', name: 'Clear unavailable state', category: 'ai', status: 'existing', launch: 'sidebar:copilot', source: 'agreed',
    description: '"AI assistant is not configured on this server" when no provider is connected.' },

  /* ---------------- Appearance & access ---------------- */
  { id: 'themes', name: 'Light, Dark and Auto', category: 'appearance', status: 'existing', launch: 'route:settings', source: 'agreed', description: 'App appearance, independent of page backgrounds.' },
  { id: 'ink-aware', name: 'Theme-aware ink', category: 'appearance', status: 'existing', source: 'agreed', description: 'Each colour has a shade tuned for light and for dark pages; existing ink never changes.' },
  { id: 'devices', name: 'Laptop, tablet and flat panel layouts', category: 'appearance', status: 'existing', launch: 'route:settings', source: 'agreed', description: 'Three densities with 36, 44 and 56 px targets; panel mode keeps controls within reach.' },
  { id: 'languages', name: 'Interface languages', category: 'appearance', status: 'new', launch: 'route:settings', source: 'both',
    description: 'English, हिन्दी, தமிழ், Español, తెలుగు and ಕನ್ನಡ for the main navigation, dock and sidebar.', note: 'Coverage in the prototype is the main navigation only; a full localisation pass is needed for production.' },
  { id: 'offline', name: 'Offline-aware', category: 'appearance', status: 'new', source: 'huecanvas',
    description: 'Shows when you are offline, keeps teaching tools working, and disables only what needs the internet.', note: 'Saving offline and syncing later needs local recovery (A2-T4) and the backend; the prototype shows the states.' },
  { id: 'low-power', name: 'Low-power mode', category: 'appearance', status: 'new', launch: 'route:settings', source: 'huecanvas',
    description: 'Turns off animations and effects for older panels.' },

  /* ---------------- Added in the Insert, Tools and voice round (2026-11-22) ---------------- */
  { id: 'builder-table', name: 'Table', category: 'insert', status: 'new', launch: 'widget:builder:table', source: 'both', keywords: 'grid rows columns csv spreadsheet',
    description: 'Choose rows and columns, type into cells or import a CSV, and place an editable table.', example: 'A results table for an experiment.' },
  { id: 'builder-mindmap', name: 'Mind map', category: 'insert', status: 'new', launch: 'widget:builder:mindmap', source: 'both', keywords: 'brainstorm spider diagram',
    description: 'Type an indented outline; branches and leaves are laid out around the topic.', example: 'Brainstorm what students already know.' },
  { id: 'builder-hierarchy', name: 'Tree diagram', category: 'insert', status: 'new', launch: 'widget:builder:hierarchy', source: 'both', keywords: 'hierarchy classification org chart diagram',
    description: 'An indented outline becomes a top-down tree.', example: 'Classify living things.' },
  { id: 'builder-process', name: 'Process flow', category: 'insert', status: 'new', launch: 'widget:builder:process', source: 'both', keywords: 'flowchart steps diagram',
    description: 'One step per line becomes numbered boxes joined by arrows.', example: 'Steps for long division.' },
  { id: 'builder-cycle', name: 'Cycle diagram', category: 'insert', status: 'new', launch: 'widget:builder:cycle', source: 'agreed', keywords: 'water cycle life cycle loop diagram',
    description: 'Stages arranged in a loop with arrows back to the start.', example: 'The water cycle.' },
  { id: 'builder-timeline', name: 'Timeline', category: 'insert', status: 'new', launch: 'widget:builder:timeline', source: 'both', keywords: 'history dates events',
    description: 'Lines written as "date: event" become a timeline.', example: 'Key events of a period in history.' },
  { id: 'builder-kanban', name: 'Kanban board', category: 'insert', status: 'new', launch: 'widget:builder:kanban', source: 'huecanvas', keywords: 'to do doing done project',
    description: 'Columns of sticky-note cards for group projects.', example: 'Track a class project.' },
  { id: 'builder-venn', name: 'Venn diagram', category: 'insert', status: 'new', launch: 'widget:builder:venn', source: 'agreed', keywords: 'compare contrast sets',
    description: 'Two overlapping sets with items in each region.', example: 'Compare mammals and birds.' },
  { id: 'builder-tchart', name: 'T-chart', category: 'insert', status: 'new', launch: 'widget:builder:tchart', source: 'agreed', keywords: 'pros cons compare',
    description: 'Two headed columns for comparisons.', example: 'Advantages and disadvantages.' },
  { id: 'builder-doc', name: 'Document block', category: 'insert', status: 'new', launch: 'widget:builder:doc', source: 'huecanvas', keywords: 'doc paragraph writing',
    description: 'A framed title and paragraphs that wrap; every word stays editable.', example: 'A definition box.' },
  { id: 'builder-slide', name: 'Slide', category: 'insert', status: 'new', launch: 'widget:builder:slide', source: 'huecanvas', keywords: 'slides presentation deck',
    description: 'Adds a new page laid out as a slide with a title and bullet points; Teach mode presents pages as slides.', example: 'Lesson objectives.' },
  { id: 'templates-insert', name: 'Templates', category: 'insert', status: 'new', launch: 'tray:insert', source: 'both', keywords: 'kwl frayer cornell lesson plan exit ticket storyboard handwriting lines week planner axes',
    description: 'KWL chart, Frayer model, Cornell notes, lesson plan, exit ticket, storyboard, handwriting lines, week planner, coordinate axes and more, placed on the current page.' },
  { id: 'stickers', name: 'Stickers and emoji', category: 'insert', status: 'new', launch: 'tray:insert', source: 'huecanvas', keywords: 'emoji stamp reward praise',
    description: 'Emoji and praise stamps, placed as board items you can move and resize.' },
  { id: 'pdf-import', name: 'PDF document', category: 'insert', status: 'new', launch: 'action:pdf', source: 'both', keywords: 'pdf worksheet import pages',
    description: 'Each page of a PDF from your device becomes a board page you can write on (up to 30 pages).', note: 'Rendered in the browser; the file is not uploaded. Keeping it with the board needs the asset API (A3-T4).' },
  { id: 'media-file', name: 'Video or sound from device', category: 'insert', status: 'new', launch: 'action:media', source: 'huecanvas', keywords: 'mp4 mp3 audio video play',
    description: 'Play a video or sound file in a window; put any video frame on the board as a picture.', note: 'Plays from this device only; saving media with a board needs the asset API (A3-T4).' },
  { id: 'csv-import', name: 'Spreadsheet (CSV)', category: 'insert', status: 'new', launch: 'action:csv', source: 'both', keywords: 'excel sheets csv data table',
    description: 'Import a CSV file saved from Excel or Google Sheets as an editable table.' },
  { id: 'web-link', name: 'Web link', category: 'insert', status: 'new', launch: 'widget:weblink', source: 'huecanvas', keywords: 'url website link',
    description: 'Put a web address on the page and open it in a new tab. YouTube links open in the video window.', note: 'The website itself is not shown on the board, because most sites block being embedded.' },

  { id: 'solver', name: 'Equation solver, step by step', category: 'maths', status: 'new', launch: 'widget:solver', source: 'huecanvas', keywords: 'solve algebra linear quadratic equation steps',
    description: 'Solves linear and quadratic equations in x and shows every step, with a check.', example: 'Model solving 3(x - 2) + 4 = 2x + 7.', note: 'Other equation types (simultaneous, cubic, calculus) need a full algebra system, which is not included.' },
  { id: 'fractions', name: 'Fractions', category: 'maths', status: 'new', launch: 'widget:fractions', source: 'agreed', keywords: 'fraction bars add subtract multiply divide compare',
    description: 'Add, subtract, multiply, divide and compare fractions with fraction bars and working.' },
  { id: 'units', name: 'Unit converter', category: 'maths', status: 'new', launch: 'widget:units', source: 'agreed', keywords: 'convert length mass volume temperature speed',
    description: 'Length, mass, volume, area, time, speed and temperature.' },
  { id: 'stats', name: 'Statistics and charts', category: 'maths', status: 'new', launch: 'widget:stats', source: 'huecanvas', keywords: 'mean median mode range bar chart data',
    description: 'Type data to get mean, median, mode and range, and place a bar chart.' },
  { id: 'hundred', name: 'Hundred square', category: 'maths', status: 'new', launch: 'widget:hundred', source: 'agreed', keywords: 'multiples primes squares number grid',
    description: 'Highlight multiples, primes or square numbers, or tap your own pattern.' },
  { id: 'clock', name: 'Teaching clock', category: 'maths', status: 'new', launch: 'widget:clock', source: 'agreed', keywords: 'time analogue digital',
    description: 'Set a time and see it on an analogue face, in digits and in words.' },
  { id: 'triangle', name: 'Triangle solver', category: 'geometry', status: 'new', launch: 'widget:triangle', source: 'agreed', keywords: 'pythagoras sine cosine rule trigonometry',
    description: 'From three sides, two sides and an angle, two angles and a side, or a right triangle: every side, angle and the area, drawn to scale.' },
  { id: 'mensuration', name: 'Area, perimeter and volume', category: 'geometry', status: 'new', launch: 'widget:mensuration', source: 'agreed', keywords: 'area volume surface perimeter circumference polygon angles',
    description: 'Formulas with the numbers substituted for 2D shapes, regular polygons and solids.' },
  { id: 'coordinates', name: 'Coordinate geometry', category: 'geometry', status: 'new', launch: 'widget:coordinates', source: 'agreed', keywords: 'distance midpoint gradient line equation',
    description: 'Distance, midpoint, gradient and the line through two points, with a graph.' },
  { id: 'nets', name: 'Nets of solids', category: 'geometry', status: 'new', launch: 'widget:nets', source: 'agreed', keywords: 'net cube prism pyramid cylinder cone fold',
    description: 'Nets of seven solids with fold lines, ready to print, cut and fold.' },
  { id: 'molar', name: 'Molar mass', category: 'science', status: 'new', launch: 'widget:molar', source: 'agreed', keywords: 'chemistry formula relative formula mass moles',
    description: 'Type a formula such as Ca(OH)2 or CuSO4·5H2O to get the molar mass and percentage composition.' },
  { id: 'lab', name: 'Lab equipment and circuit symbols', category: 'science', status: 'new', launch: 'widget:lab', source: 'huecanvas', keywords: 'beaker flask burner circuit cell lamp resistor diagram',
    description: 'Draw apparatus and circuit diagrams from standard symbols.' },
  { id: 'pendulum', name: 'Pendulum simulation', category: 'science', status: 'new', launch: 'widget:pendulum', source: 'huecanvas', keywords: 'physics period gravity simulation',
    description: 'Change length, angle and planet; compare the measured period with the formula.' },
  { id: 'projectile', name: 'Projectile simulation', category: 'science', status: 'new', launch: 'widget:projectile', source: 'huecanvas', keywords: 'physics range trajectory simulation',
    description: 'Launch speed, angle and height; see range, maximum height and flight time.' },
  { id: 'world-clock', name: 'World clock', category: 'geography', status: 'new', launch: 'widget:worldclock', source: 'agreed', keywords: 'time zones countries',
    description: 'Local time, day and UTC offset in cities around the world.' },
  { id: 'quiz', name: 'Quiz cards', category: 'classroom', status: 'new', launch: 'widget:quiz', source: 'huecanvas', keywords: 'question multiple choice reveal',
    description: 'Write multiple-choice questions, ask the class, then reveal the answer.', note: 'Students answer aloud or on paper.' },
  { id: 'poll', name: 'Show-of-hands poll', category: 'classroom', status: 'new', launch: 'widget:poll', source: 'huecanvas', keywords: 'vote survey hands',
    description: 'Count a show of hands and put the results on the board as a bar chart.' },
  { id: 'wheel', name: 'Spin the wheel', category: 'classroom', status: 'new', launch: 'widget:wheel', source: 'huecanvas', keywords: 'random names game spinner',
    description: 'Spin to pick a name, topic or question; optionally remove each pick.' },
  { id: 'wordguess', name: 'Word guess', category: 'classroom', status: 'new', launch: 'widget:wordguess', source: 'huecanvas', keywords: 'spelling vocabulary game letters',
    description: 'A hidden word game for spelling and key vocabulary.' },
  { id: 'student-devices', name: 'Answers from student devices', category: 'classroom', status: 'deferred', source: 'huecanvas',
    description: 'Students answer quizzes and polls on their own phones or tablets.', note: 'Needs student devices and a realtime backend. Student accounts and realtime collaboration are out of scope for the initial phases (architecture §1, ADR-008).' },
  { id: 'dictation', name: 'Dictation (speech to text)', category: 'text', status: 'new', launch: 'voice:dictate', source: 'agreed', keywords: 'speech voice microphone type',
    description: 'Speak and your words are typed onto the page, in the interface language.', note: 'Uses the browser speech recognition (Chrome and Edge send audio to their speech service, so it needs the internet). Not available in Firefox.' },
  { id: 'captions', name: 'Live captions', category: 'live', status: 'new', launch: 'voice:captions', source: 'agreed', keywords: 'subtitles speech accessibility hearing',
    description: 'Shows what you say as captions across the bottom of the screen while you teach.', note: 'Uses the browser speech recognition; accuracy depends on the microphone and the room.' },
  { id: 'voice-commands', name: 'Voice and typed commands', category: 'ai', status: 'new', launch: 'voice:commands', source: 'agreed', keywords: 'voice control assistant command hands free tool calling',
    description: 'Say or type what you want: "start screen recording", "set a timer for 5 minutes", "open the periodic table", "next page", "red pen", "what is 12 times 8". Hands-free mode listens for "Board, ...".', note: 'Commands are understood on the device from a fixed set of phrases; speech to text uses the browser speech service. Starting a screen recording still needs one tap when the browser asks what to share.' },

  /* ---------------- Added from the second HueCanvas review (2026-12-06) ---------------- */
  { id: 'start-canvas', name: 'Opens straight to a canvas', category: 'pages', status: 'new', source: 'huecanvas', keywords: 'start first open home',
    description: 'Opening Chalk-and-Talk goes straight to the board used last on this device, or a new blank board. The Boards screen is one tap away.' },
  { id: 'saved-device', name: 'Saved on this device', category: 'pages', status: 'new', source: 'huecanvas', keywords: 'save offline storage autosave',
    description: 'Every change is kept in this browser on this device, so a reload or a lost connection never loses the lesson.', note: 'Saving to an account and other devices needs the backend (A1-T4) and local recovery (A2-T4).' },
  { id: 'marker', name: 'Marker', category: 'draw', status: 'new', launch: 'tool:marker', source: 'huecanvas', keywords: 'felt tip thick pen',
    description: 'A broad, even felt-tip line for headings and diagrams that must be seen from the back.' },
  { id: 'fading', name: 'Fading ink', category: 'draw', status: 'new', launch: 'tool:fading', source: 'huecanvas', keywords: 'disappearing ink explain',
    description: 'Write or draw to explain; the ink fades after about three seconds and is never saved.' },
  { id: 'fill', name: 'Fill', category: 'draw', status: 'new', launch: 'tool:fill', source: 'huecanvas', keywords: 'paint bucket colour fill',
    description: 'Tap a shape, solid or sticky note to fill it with the current colour.' },
  { id: 'two-colour', name: 'Two-colour pen', category: 'draw', status: 'new', launch: 'tool:pen', source: 'huecanvas', keywords: 'stylus eraser end second colour',
    description: 'Turn the stylus round, or hold its eraser button, to write in a second colour. Off, that end rubs out.', note: 'Needs a stylus that reports its eraser end, as most Windows and IFP pens do.' },
  { id: 'eraser-options', name: 'Eraser sizes and remove all by type', category: 'draw', status: 'new', launch: 'tool:eraser', source: 'huecanvas', keywords: 'eraser size remove drawing text shapes',
    description: 'Small, medium or big eraser, and one tap to remove all the drawing, text or shapes on a page (undoable).' },
  { id: 'partial-erase', name: 'Rub out part of a stroke', category: 'draw', status: 'deferred', source: 'huecanvas',
    description: 'Erase only the part of a stroke the eraser touches.', note: 'The v1 canvas schema erases whole strokes; partial (pixel) erase is deferred in the schema (§4.1).' },
  { id: 'palm-eraser', name: 'Palm eraser', category: 'draw', status: 'new', launch: 'route:settings', source: 'huecanvas', keywords: 'hand rub touch erase',
    description: 'On a touch screen, rubbing with the side of your hand erases, whatever tool is selected. On by default; switch off in Settings.' },
  { id: 'snap', name: 'Snap to the grid', category: 'pages', status: 'new', launch: 'route:settings', source: 'huecanvas', keywords: 'align grid snap',
    description: 'Moved items and new shapes jump to the 32-pixel page grid. Switch on in Settings.' },
  { id: 'replay', name: 'Replay drawing', category: 'live', status: 'new', launch: 'action:replay', source: 'huecanvas', keywords: 'playback replay order steps',
    description: 'Replays the page item by item in the order it was made, to recap how a solution was built.' },
  { id: 'screen-capture', name: 'Draw on a screen capture', category: 'live', status: 'new', launch: 'action:screen', source: 'huecanvas', keywords: 'draw on screen annotate desktop capture',
    description: 'Captures your screen, a window or a tab as a picture on a new page, ready to draw on.', note: 'Drawing directly over other apps needs a desktop app; a web page cannot draw outside the browser.' },
  { id: 'easy-read', name: 'Easy-read text', category: 'appearance', status: 'new', launch: 'route:settings', source: 'huecanvas', keywords: 'dyslexia spacing accessibility',
    description: 'More space between letters, words and lines in the interface, and no slanted text.' },
  { id: 'high-contrast', name: 'High contrast', category: 'appearance', status: 'new', launch: 'route:settings', source: 'huecanvas', keywords: 'accessibility borders contrast',
    description: 'Stronger borders, darker secondary text and thicker focus rings.' },
  { id: 'reduce-motion', name: 'Reduce motion', category: 'appearance', status: 'new', launch: 'route:settings', source: 'huecanvas', keywords: 'animation accessibility',
    description: 'Stops animations and moving effects in the interface.' },
  { id: 'hand-drawn', name: 'Hand-drawn look for shapes', category: 'shapes', status: 'deferred', source: 'huecanvas',
    description: 'Draw shapes with a sketchy, hand-made line.', note: 'A rendering style for the canvas engine (Agent 2); not agreed for phase 1.' },
  { id: 'custom-surface', name: 'Any board colour', category: 'pages', status: 'deferred', source: 'huecanvas',
    description: 'Pick any colour for the page.', note: 'The approved design uses three surfaces with tested ink contrast (CR-A1-1); free colours would break the ink-visibility guarantee.' },

  /* ---------------- Generative tools (2026-12-06) ---------------- */
  { id: 'equation-balancer', name: 'Equation balancer', category: 'science', status: 'new', launch: 'widget:equation', source: 'agreed', keywords: 'chemical equation balance coefficients reaction',
    description: 'Type any chemical equation (ions too) and it is balanced exactly, with an atom-count check.' },
  { id: 'atom', name: 'Atoms and electrons', category: 'science', status: 'new', launch: 'widget:atom', source: 'agreed', keywords: 'electron configuration shells bohr ion orbital',
    description: 'Any element or ion: electron configuration (with Cr and Cu exceptions), short form, shells and a Bohr diagram for the board.' },
  { id: 'practice', name: 'Practice question generator', category: 'maths', status: 'new', launch: 'widget:practice', source: 'agreed', keywords: 'worksheet questions generate answers differentiation',
    description: 'Fresh sets of questions on 11 topics at three levels, checked by calculation; answers go on their own page.' },
  { id: 'factors', name: 'Prime factors, HCF and LCM', category: 'maths', status: 'new', launch: 'widget:factors', source: 'agreed', keywords: 'factor tree prime index form hcf lcm',
    description: 'A factor tree for any number, index form, and the HCF and LCM of two numbers.' },
  { id: 'sequence', name: 'Sequences', category: 'maths', status: 'new', launch: 'widget:sequence', source: 'agreed', keywords: 'nth term arithmetic geometric quadratic pattern',
    description: 'Type the terms: the rule (linear, geometric, quadratic or Fibonacci-type), the difference table, the next terms and any term.' },
  { id: 'probtree', name: 'Probability tree', category: 'maths', status: 'new', launch: 'widget:probtree', source: 'agreed', keywords: 'probability tree bag replacement fractions',
    description: 'Describe a bag, choose the draws and with or without replacement: the tree and exact probabilities are drawn.' },
  { id: 'written', name: 'Written methods', category: 'maths', status: 'new', launch: 'widget:written', source: 'agreed', keywords: 'long division column addition subtraction multiplication method',
    description: 'Column addition and subtraction, long multiplication and division for any numbers, laid out digit by digit with every step.' },
  { id: 'tracing', name: 'Handwriting tracing sheet', category: 'text', status: 'new', launch: 'widget:tracing', source: 'agreed', keywords: 'handwriting cursive print tracing practice lines',
    description: 'Type words to practise: a model row, faint rows to trace and a blank row, in print or cursive, on four-line paper.' },
];

export const featuresIn = (c: CategoryId) => FEATURES.filter((f) => f.category === c);
export const STATUS_LABEL: Record<FeatureStatus, string> = {
  existing: 'Existing', new: 'New', integration: 'Needs integration', deferred: 'Deferred',
};
