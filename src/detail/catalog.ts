export interface ComponentInfo {
  id: string;
  name: string;
  group: string;
  color: string;
  description: string;
  evidence: string;
  source: string;
}
const overview = 'https://www.bbt-se.com/en/brenner-base-tunnel/project-overview/';
const service = 'https://www.bbt-se.com/en/newsroom/detail/bbt-exhibition-at-innsbruck-central-station-from-exploratory-tunnel-to-service-tunnel/';
export const components: ComponentInfo[] = [
  {id:'lining',name:'Concrete lining',group:'Structure',color:'#b9b8aa',description:'The lining forms the finished tunnel envelope. Close views automatically expose the interior. Selecting a buried system makes surrounding structural elements translucent.',evidence:'Illustrative lining and segment joints. Main-tube internal diameter is represented as 8.1 m; construction sections vary.',source:overview},
  {id:'invert',name:'Invert & track slab',group:'Structure',color:'#8d9996',description:'The base of the tunnel supports the railway and creates space for drainage beneath the track. The model separates the slab from the lining.',evidence:'Representative geometry; slab thickness and reinforcement are not engineering data.',source:overview},
  {id:'rails',name:'Rails & sleepers',group:'Railway',color:'#d2d7d1',description:'A single railway track runs through each main tube. Rails and sleepers are modeled as separate physical elements.',evidence:'Standard-gauge illustration. Sleeper spacing and rail sections are representative.',source:overview},
  {id:'walkways',name:'Maintenance walkways',group:'Railway',color:'#bdc7a6',description:'Raised paths beside the track make the tunnel accessible on foot. Their position also helps explain the scale of the track and the clearance envelope.',evidence:'Illustrative cross-section, not a certified escape-route design.',source:overview},
  {id:'power',name:'Overhead power',group:'Railway',color:'#d5b875',description:'A contact wire and its supports run above the track. The overhead system supplies electric traction.',evidence:'Representative electrification model. Wire heights, support spacing, and equipment are not as-built.',source:overview},
  {id:'cables',name:'Cable trays & conduits',group:'Services',color:'#b4a0ed',description:'Separated cable runs illustrate how power, communications, and control systems can be carried through the tunnel.',evidence:'Illustrative routing and cable counts. Actual equipment layouts are unavailable.',source:overview},
  {id:'drainage',name:'Drainage pipes',group:'Services',color:'#65dce5',description:'Pipes below the walkway and track illustrate collection of water. The lower service tunnel also has an important drainage role.',evidence:'Drainage function documented by BBT SE. Pipe diameters, connections, and inspection points are illustrative.',source:service},
  {id:'firewater',name:'Fire-water main & hydrants',group:'Safety',color:'#ef9970',description:'A dedicated pipe, couplings, and hydrant branches illustrate a fire-fighting water installation.',evidence:'Illustrative equipment and placement; not a fire-safety or operational plan.',source:overview},
  {id:'lighting',name:'Lighting & signs',group:'Safety',color:'#e4edbe',description:'Luminaires and direction signs give the model a human scale and show how tunnel systems can support maintenance and evacuation.',evidence:'Illustrative fixtures and sign positions, not commissioned equipment.',source:overview},
  {id:'crosspassage',name:'Cross-passage',group:'Connections',color:'#f1b66a',description:'Cross-passages link the main tubes. The project overview specifies a typical interval of 333 m, used here to distribute representative connections along the mapped corridor.',evidence:'Connection principle and typical interval documented. These passage shapes and locations are illustrative.',source:overview},
  {id:'doors',name:'Cross-passage doors',group:'Safety',color:'#8fc4ae',description:'Doors at the ends of the representative cross-passage help distinguish the rail tube from the connecting space.',evidence:'Illustrative doors, frames, and handles. No door schedules or exact dimensions are available.',source:overview},
  {id:'service',name:'Exploratory / service tube',group:'Connections',color:'#b4a0ed',description:'The third tunnel sits between and below the main tubes. It supports drainage and maintenance after serving geological exploration and construction.',evidence:'Approximately 6 m diameter and 12 m lower are published project dimensions. This segment is an illustration.',source:'https://www.bbt-se.com/en/brenner-base-tunnel/project-overview/servicetunnel/'},
  {id:'shaft',name:'Vertical service connection',group:'Connections',color:'#90bed5',description:'A representative vertical connection links the levels. BBT SE describes connecting shafts at 1,000 m intervals in its December 2026 service-tunnel update.',evidence:'Function and interval documented. Shaft diameter, ladder, landing, and position are illustrative.',source:service},
  {id:'niche',name:'Technical niche & cabinets',group:'Services',color:'#98b4c6',description:'A side niche in the service tube illustrates the spaces being created for technical systems, with representative cabinets and a maintenance landing.',evidence:'Additional technical niches documented. Equipment, counts, and dimensions are illustrative.',source:service},
  {id:'access',name:'Lateral access opening',group:'Connections',color:'#e4ac73',description:'Approach a junction of a mapped lateral access route and the main tunnel. Choose a named access in Underground network to explore its full length or fly inside.',evidence:'Access routes at Ampass, Ahrental, Wolf and Mules are mapped by OSM. Terminal links, vertical profiles, cross-sections and equipment are illustrative.',source:overview},
];
export const componentIds = components.map(component => component.id);
export const componentById = (id: string) => components.find(component => component.id === id);
