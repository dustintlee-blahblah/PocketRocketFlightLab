/**
 * Field help: the small "i" button beside each input, and the text it shows.
 */
import { BLD } from "../builder/builder-ui.js";
import { units } from "../design/defaults.js";
import { learnChapters } from "./learn-content.js";
import { learnOpen } from "./learn.js";
import { uname } from "./units.js";
/* ---------- field help: a small "i" button beside each input opens a box explaining how to fill it in ---------- */
/**
 * The HTML of an "i" button that opens a help box (empty if there is no help text).
 * @param {string} title box title (HTML tags are stripped)
 * @param {string} txt help text
 * @param {string} [learn] the Learn chapter its box links to ("Learn more"), if any
 * @returns {string} HTML
 */
export function infoBtn(title, txt, learn) {
  if (!txt) return "";
  const q = (x) => String(x).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]),
    t = String(title).replace(/<[^>]*>/g, "");
  return `<button class="ib" type="button" data-title="${q(t)}" data-info="${q(txt)}"${learn ? ` data-learn="${q(learn)}"` : ""} aria-label="About ${q(t)}">i</button>`;
}
/**
 * Help text for the form fields, by key (a function where the text depends on the design).
 */
const FIELD_INFO = {
  elev: "Height of the launch site above sea level. It sets the air pressure and density the rocket starts in, unless you enter a barometer reading under Ambient conditions.\n\nWith a connection it’s looked up from the site’s coordinates, anywhere in the world. If the club gives its own figure, enter that.",
  lon: "The launch site’s longitude in degrees. Use a negative number west of Greenwich (all of North and South America) and a positive number east of it (for example −111.9 for Salt Lake City, 151.2 for Sydney).\n\nIt’s used to fetch the weather forecast for the site (Ambient conditions) and is written into OpenRocket files you save.",
  lat: "The launch site’s latitude in degrees. Use a positive number north of the equator and a negative number south of it (for example 40.7 for New York, −33.9 for Sydney).\n\nIt sets how much the earth’s rotation (the Coriolis effect) bends the flight, which matters mostly for high, long flights.",
  waiver:
    "The highest the rocket may fly: the field's FAA waiver or the club's ceiling. Set whether it's measured from the ground (AGL) or from sea level (MSL) below; FAA waivers are often given above sea level, so the app subtracts the field elevation.\n\nThe RSO Checklist compares the apogee with it, and the dispersion run's 95th-percentile apogee when you've run one.\n\n0 means not set.",
  waiverRef:
    "Whether the waiver ceiling is a height above the ground at the field (AGL) or an altitude above sea level (MSL), as many FAA waivers are written.",
  recRadius:
    "How far from the pad the rocket can land and still be inside the recovery area: the distance to the nearest field boundary, road or hazard in the direction it will drift.\n\nThe RSO Checklist compares the landing distance with it, and the far edge of the dispersion run's 95% landing ellipse when you've run one.\n\n0 means not set.",
  cert: "Your high-power certification. It sets the largest total impulse you can fly: none allows model rockets (G and smaller, up to 320 N·s in all); Level 1 allows H and I; Level 2 J, K and L; Level 3 M, N and O.\n\nFor clusters and two-stage rockets the impulse of every motor counts. A certification attempt flies one level up under the rules of NAR or Tripoli.",
  flightType:
    "Certification flight: an attempt at the next certification level (set the level you hold now in Settings → Profile). A motor above your certification switches this to Certification on its own. The checklist then checks that the motor is the right class for that attempt.\n\nFirst flights of a new design and other unusual flights are usually announced as heads-up flights: everyone on the field watches the launch. The RSO Checklist reminds you of this.\n\nClustered and two-stage rockets are complex rockets, which need larger distances from the pad; the app spots those itself.",
  rail: () =>
    `Length of the launch rail or rod the rocket slides along before it’s free. A longer rail gives more speed at rail exit, which keeps the rocket straighter in wind. A rail shorter than ${units === "imp" ? "2.5 ft" : "0.76 m"} gets a warning.`,
  angle:
    "How far the rail is tilted from straight up, in degrees. 0 is vertical. Most clubs allow up to 20°.\n\nOn a windy day the rail is usually tilted a few degrees into the wind, and that tilt costs height: enter what the rail was really set to. On a Harvey Mudd College flight in an 18 mph wind the rail stood 8° from vertical; with that entered the simulated rocket tilted as far as the real one in its first seconds (about 20°), and the predicted apogee came down 6%.",
  railType:
    "What guides the rocket off the pad. The RSO Checklist checks that it suits the rocket: rods need a rod-type launch lug big enough to slide over them, and 1010 and 1515 rails need rail buttons or a rail-type launch lug of that size (1010 fits 1010 rails; 1515 fits 1515 rails). It's saved with a launch site. Launching warns when the rocket has no lug or buttons, or ones that don't suit the pad; a launch tower needs none, and neither does a rocket with a fly-away rail guide (a protuberance of that shape in the builder). It doesn't change the simulated flight: set the rail length to the guide's length above the rocket's lowest lug or button.",
  railMode:
    "Into the wind tilts the rail toward the wind, the usual practice: the rocket climbs upwind (weathercocking turns it that way too) and drifts back toward the pad under its chute.\n\nToward a set direction lets you choose the compass direction instead.",
  railDir:
    "The compass direction the top of the rail points toward, in degrees: 0 = north, 90 = east, 180 = south, 270 = west.\n\nUsed only when Rail leans is set to Toward a set direction.",
  cone: "Half-angle of the safety cone around vertical, in degrees. The app checks whether the rocket tips beyond it while the motor is still burning.\n\n20° is the launch-angle limit in the NAR and Tripoli safety codes.",
  tempC:
    "Air temperature at the pad. It sets the air density and the speed of sound, so it changes both drag and Mach number.",
  pressure:
    "The barometer reading at the pad itself (station pressure), not the sea-level “altimeter setting” given in weather reports.\n\nLeave it at 0 to use the standard pressure for the field elevation.",
  dewC: "The temperature the air would have to cool to for dew or fog to form. The closer it is to the air temperature, the more humid the air and the lower any clouds are likely to be. Get weather fills it in; it's shown for planning and doesn't change the flight (Relative humidity is what the simulation uses).",
  ceiling:
    "How high the bottom of the lowest clouds is, measured above the pad (the same way as apogee). 0 means clear: no clouds worth counting.\n\nRockets must never be flown into clouds, so the RSO Checklist compares the predicted apogee with it. Get weather estimates it from the forecast cloud cover at each pressure level (the lowest level where clouds cover about a quarter of the sky or more), so treat it as a rough guide and look at the sky on the day.",
  cloudLow:
    "Share of the sky covered by low clouds and fog, from the ground up to about 10,000 ft (3 km). Get weather fills it in.\n\nWhat the RSO Checklist uses is the cloud cover at the heights the rocket actually flies through, up to its predicted apogee: high-power flights (FAA Part 101.25) may not go to any altitude where clouds cover more than five-tenths of the sky. After a forecast that's worked out from the cloud cover at each forecast level; if you type these three in yourself, from the three bands.",
  cloudMid:
    "Share of the sky covered by mid-level clouds, about 10,000–26,000 ft (3–8 km). Get weather fills it in. See Low cloud cover for how the RSO Checklist uses it.",
  cloudHigh:
    "Share of the sky covered by high clouds, above about 26,000 ft (8 km): mostly thin cirrus, which makes the whole sky look cloudy on forecasts but is far above almost every rocket. Get weather fills it in.",
  vis: "How far you can see horizontally. High-power flights (FAA Part 101.25) need at least 5 miles (8 km); the RSO Checklist checks it. 0 means not set. Get weather fills it in.",
  precip:
    "The forecast chance of rain or snow at the launch hour. Shown for planning; it doesn't change the flight. The RSO Checklist flags a chance of 50% or more.",
  humidity:
    "Relative humidity at the pad, 0–100%. Humid air is slightly lighter than dry air; the effect is small (about 1.5% less density at 30 °C and 100%). 0 means dry air.",
  wind: "Average wind speed at the pad, measured at the height given in Wind measured at height.",
  windRef:
    "The height above the ground where the wind speed was measured: for example about 6 ft (2 m) for a hand-held meter, or 33 ft (10 m) for weather-station reports. The app adjusts the wind for height from here.",
  windProfile:
    "How the wind grows with height up to about 3,300 ft (1 km).\n\nTypical day uses the 1/7 power law. Calm mornings and evenings have stronger growth with height. Same at all altitudes keeps the pad wind everywhere.\n\nIf you fill in Winds aloft, those levels take over above the lowest one.",
  windDir:
    "The compass direction the wind blows from, in degrees: 0 = from the north, 90 = from the east, 180 = from the south, 270 = from the west. Weather reports give wind direction the same way.",
  turb: "Adds a repeatable gust pattern on top of the steady wind, as a percent of the wind speed. 0 is a steady wind; 10–20% is typical.",
  ignMinAlt:
    "The sustainer won’t light if the rocket is below this height above the pad at ignition time, like the altitude lockout on a staging altimeter.\n\n0 means no limit.",
  ignMaxTilt:
    "The sustainer won’t light if the rocket is tilted more than this angle from vertical at ignition time, so a rocket that has weathercocked badly doesn’t fire its upper stage sideways.\n\n0 means no limit.",
  motorDT:
    "How much warmer the motor is than the air. Use a negative number if it’s colder.\n\nA motor stored in a hot car burns faster and harder for a shorter time; a cold one slower and softer. Thrust changes about 0.2% per °C (0.1% per °F), with the same total impulse.\n\n0 means the motor is at air temperature.",
  thrustMis:
    "Angle between the motor’s thrust and the rocket’s centerline, in degrees. A tilted motor pushes the rocket sideways in a direction that turns as it rolls, which makes it cone and lose altitude.\n\nTypical: 0.1–0.5°. 0 is a perfectly straight motor.",
  finMis:
    "How far one fin is twisted from straight, in degrees. A crooked fin makes the rocket roll and pushes it sideways, and can drive roll lock-in.\n\nTypical: 0.1–0.5°. 0 is a perfectly straight fin.",
  cgOff:
    "How far the CG sits off the centerline, for example from an off-center altimeter bay or ballast. The thrust then pushes past the CG and turns the rocket.\n\n0 is centered.",
  clusterFail:
    "Yes flies the rocket with one outer motor of a cluster not lighting. The dud’s weight stays on board and the remaining thrust is off-center.\n\nApplies only to rockets with clustered motors.",
  mcN: "How many flights to run. More flights give a steadier result but take longer: 100 is a good start, fewer on a phone.",
  mcWind:
    "Spread of the wind speed, as one standard deviation in percent of the wind you entered. 25% means about two-thirds of the flights see a wind within ±25% of it.",
  mcDir: "Spread of the wind direction, as one standard deviation in degrees.",
  mcImp:
    "Spread of the motor’s total impulse, as one standard deviation. Certified motors typically vary 2–5% from their rated impulse.",
  mcMass: "Spread of the rocket’s weight, as one standard deviation, for uncertainty in what you weighed or estimated.",
  mcBal:
    "Spread of the distance between the CG and the CP, as a share of the rocket’s length (one standard deviation). The default 3.8% is how far the app’s CP estimate was off on average (root-mean-square) against wind-tunnel and flight measurements of nine finned rockets; raise it if your CG is an estimate rather than measured. Each flight moves the CG by a random amount, so marginal rockets tumble in some of them.",
  mcCd: "Spread of the drag, as one standard deviation, for uncertainty in the drag estimate and surface finish.",
  mcAngle: "Spread of the rail angle, as one standard deviation in degrees, for how accurately the rail is set.",
  mcDelay:
    "Spread of the motor's ejection delay, as one standard deviation. Delay grains are typically within about ±10% of their rating (two standard deviations of 5%), so the chute can come out early or late. Applies when the motor's charge deploys the chute.",
  mcChute:
    "Spread of each parachute's drag, as one standard deviation. Real canopies swing, breathe and lose drag in gusts, so the descent rate varies from flight to flight.",
  mcThermal:
    "Rising and sinking air during the descent, as one standard deviation of the vertical air speed. Each flight gets its own steady draft: up holds the rocket in the air longer and carries it farther, down brings it in sooner. Calm mornings: 0. A sunny desert afternoon: about 1–2 mph (0.5–1 m/s), with thermals of 5 mph or more possible. It fades out above about 10,000 ft and near the ground.",
  mcMis:
    "Spread of the thrust misalignment, as one standard deviation in degrees. Each flight gets a random amount in a random direction.",
};
/**
 * The help text of a form field.
 * @param {string} k field key
 * @returns {string}
 */
export function fieldInfo(k) {
  const v = FIELD_INFO[k];
  return typeof v === "function" ? v() : v || "";
}
/**
 * The help text of a builder field, by part type and key.
 * @param {object} F builder field: key and part p
 * @returns {string}
 */
export function bldInfo(F) {
  // the second altimeter's fields read as the first's, and a stack's Cd as the rocket's
  const k = F.key.replace(/^a2/, "a1").replace(/^cdOverride[23]$/, "cdOverride"),
    t = F.p ? F.p.type : null,
    two = typeof BLD !== "undefined" && BLD && BLD.stages.length > 1;
  const LU = uname("len");
  const T = {
    name: t
      ? "A name for this part, shown in the Design Tree."
      : "The rocket’s name, shown in the title and in the report. It’s separate from the design file name.",
    finish:
      (t
        ? "This part’s surface finish. Rougher finishes add skin-friction drag."
        : "The surface finish for every part. Rougher finishes add skin-friction drag.\n\nAs set on each part keeps the finishes from the design file.") +
      "\n\nPick the finish the rocket really has: it can change the predicted altitude more than most settings, most on fast rockets.\n\nFor an ordinary painted rocket choose Regular paint (60 µm). The number stands for the whole surface as it flies, not the paint film alone: tube spirals, seams, decals, fillets and the paint’s own texture all count. Weighed flights of kit rockets matched the predictions with this choice and their rail buttons counted, and were 4 to 23% lower than predicted with Polished and no rail buttons. Smooth paint: glossy (40 µm) is for a clean glossy paint job with its seams and spirals filled but not sanded afterward. Smooth paint: wet-sanded (20 µm) is for a glossy finish that has also been wet-sanded; up to that roughness the drag is the same as polished at most flight speeds. Choose Optimum or Polished only for a surface that really is sanded and polished all over, and the rougher ones for bare cardboard, unfilled tube spirals or fiberglass weave. The roughness values are estimates, not measurements of real rocket finishes.",
    finishUm:
      "The roughness of the surface as a height in micrometres (µm, thousandths of a millimetre), for a finish the list doesn’t have: a measured value, or one from another program. 0 is perfectly smooth.\n\nFor scale: polished metal is 0.5 to 2 µm, carefully sanded paint about 5 µm, a typical painted rocket about 60 µm as it flies (seams, decals and fillets included).\n\nOpenRocket has no such setting: a file saved here names the nearest finish it knows and keeps your number for this app.",
    known: t
      ? F.p && F.p.knownCalc
        ? "This part’s weight. With Override on, it uses the weight RockSim calculated (kept from the design file); switch Override off to calculate it from the part’s size and material instead."
        : "This part’s weight. Off, it’s calculated from the part’s size and material. Switch Override on to enter a weighed value, which replaces the calculated one."
      : "The rocket’s weight ready to fly, without its motor. Off, it’s the total the parts add up to. Switch Override on to enter the weight you measured, which replaces that total.",
    knownAll:
      "Tick if the weight you entered includes everything attached inside this part (fins, mounts, recovery and so on), so those parts aren’t counted twice.",
    knownCg:
      "The balance point without the motor, measured from the nose tip (for a booster, from its front end). Off, it’s worked out from the parts. Switch Override on to enter the point you measured, balancing the rocket ready to fly without its motor.",
    dryInertia:
      "The rocket’s resistance to turning end over end about its CG, without the motor. It sets how quickly the rocket weathercocks and how strongly it oscillates.\n\nOff, it’s estimated from the parts. Switch Override on to enter a measured value (for example from a swing test).",
    cdo: "A fixed drag coefficient for this part from the design file. Override on uses it; off calculates the part’s drag. For fins, rail buttons and lugs it is for each one, as OpenRocket counts it.",
    otherCd:
      "Extra drag coefficient for things the parts don’t include, such as camera shrouds, switch bands or screw heads. Usually 0.",
    cdOverride:
      "The rocket’s drag coefficient. Off, it’s calculated from the shape and finish at every speed (the field shows it at Mach 0.3). Switch Override on to use one fixed Cd at every speed instead, such as RockSim’s fixed Cd or one from a real flight.\n\nA staged rocket flies as more than one airframe (the whole stack, then the sustainer alone), and each has its own Cd here, used for its own part of the flight.",
    recCfg:
      "How the parachutes are deployed. This is the one place to set it; each parachute then just has a role (drogue or main).\n\nMotor ejection: the motor's own charge puts the parachute out, after the delay set under Motor Settings on the Motor tab.\n\nOne altimeter: an altimeter fires a charge at apogee and, with a separate main (or a main and no drogue), a second charge at a set height on the way down.\n\nTwo altimeters: two separate altimeters, each on its own battery and switch with its own charges, so one failure doesn't lose the recovery. Whichever fires first does the work. Tripoli requires two fully separate systems for Level 3.\n\nA chute release can be used with any of these.\n\nCustom keeps each parachute's own opening setting, for set-ups these don't cover (a timer, or a design file that doesn't fit one of them).\n\nThe Recovery Plan on the Results tab lists every charge in order and flies the flight again as if each one failed.",
    a1Model:
      "Which altimeter it is, if it's in the list (the ones that can fire a charge). Any altimeter leaves it open. With a model chosen, the Recovery Plan says so when the flight is past what that altimeter can do: an altimeter that fires at apogee only can't fire a main charge, and a flight can be past its accelerometer's range or the highest it reads.",
    a1Apo:
      "How long after apogee this altimeter fires its apogee charge. 0 fires at apogee. With two altimeters, set the second 1 to 2 seconds later so the two charges don't fire together.",
    a1Main:
      "The height above the pad, on the way down, where this altimeter fires its main charge. 500 to 1,000 ft (150 to 300 m) is usual. With two altimeters, set the second 50 to 100 ft (15 to 30 m) lower.",
    recSolo:
      "With one parachute and an altimeter: at the apogee charge it opens at apogee (single deploy). At the main charge the apogee charge only separates the rocket, which falls without a drogue until the main charge opens the parachute lower down (a dual deploy with no drogue).",
    crOn: "Tick this when the main (or the only parachute) is wrapped in a chute release, such as a Jolly Logic Chute Release. The first charge (the motor's, or an altimeter's apogee charge) puts the bundled chute out, the rocket comes down fast on the bundle, and the release lets the chute open at its set height. It gives a dual deploy's shorter walk from a single charge.\n\nThe Recovery Plan also flies the flight as if the release stayed shut.",
    crAlt:
      "The height above the pad the chute release is set to open at. 300 to 500 ft (90 to 150 m) is usual. With an altimeter's main charge as well, the chute opens at whichever is lower.",
    role: "Drogue: the small parachute (or streamer) that opens at the first charge, at apogee or at the motor's ejection charge. Main: the large one that opens lower down, at the main charge or when its chute release opens. Which charges there are is set under Recovery, in the Design Tree.",
    bayDia:
      "The inside diameter of the altimeter bay, for its static port size (Results, Recovery plan). Blank uses the body's diameter.",
    bayLen:
      "The length of the altimeter bay, for its static port size (Results, Recovery plan): PerfectFlite's rule sizes the ports from the bay's diameter and length.",
    mainRating:
      "The load the main chute and its harness (shock cord, swivel, quick links) are rated to hold: the weakest of them. The Recovery plan compares the main's opening load with it. Blank to leave it out.",
    finFillet:
      "The radius of the glue fillet along each side of every fin where it meets the body. One value for the whole rocket: changing it here changes it for every fin set. It is saved in the file as OpenRocket's fin fillet radius on each fin set, adds the fillets' weight, and goes into the STEP or STL file (Export CAD) as a rounded joint, which matters for CFD (a fillet changes the airflow at the fin root). 0 means no fillet. Leave it blank to keep whatever a file you opened gave each fin set.",
    blMode:
      "Turbulent from the nose is right for nearly all rockets, since nose tips, joints and lugs trip the airflow early.\n\nNatural transition lets the flow stay smooth (laminar) over the front of a very smooth, polished rocket, which lowers friction drag.",
    ignDelay: "Seconds between the booster burning out and the sustainer motor lighting.",
    sepDelay:
      "Seconds after this stage's motor burns out that it separates from the stage above. If the stage above lights first, the stages separate when it lights (hot staging).",
    shape:
      t === "bump"
        ? "What the item looks like to the air.\n\nBlunt box: about as long as it is tall, such as a bare camera or a switch box.\nLong blunt box: more than twice as long as tall.\nLong box, sloped front: a long box whose front face slopes up to its full height (about 30° to the body, or gentler) and whose back end is square, such as a camera housing with a ramped front.\nUpright cylinder: an antenna stub, a bolt head.\nStreamlined: a shroud with a rounded front and a tapered back, shaped along its whole length.\n\nA long fairing with a straight middle and short pointed ends is Streamlined too: give the length of one end under Length of each tapered end.\n\nA blunt box has about 17 times the drag of a streamlined shroud of the same width and height; a long box or an upright cylinder, about two thirds of the blunt box’s; a long box with a sloped front, about a third (most of what is left is the square back end).\n\nAn item sits on one side of the body, so its weight and drag also turn the rocket (see Angle around the body).\n\nThe drag also grows with width times height, and a little with how far back the item sits (the slow air near the body is thinner near the nose)."
        : t === "fins"
          ? "Trapezoid fins are set by root chord, tip chord, span and sweep; elliptical fins by root chord and span; free-form fins by a list of outline points."
          : "The profile shape. Ogive and Haack (von Kármán) shapes have the lowest drag at most speeds; a cone does well above Mach 1. The Shape parameter, where shown, fine-tunes the shape.",
    param:
      "Fine-tunes the shape. Choosing a shape sets it to that shape’s usual value (ogive 1, parabolic 1, power series 0.5, Haack 0); change it here if yours differs.\n\nOgive: 1 is a tangent ogive, 0 is a cone.\nPower series: 1 is a cone; smaller values are blunter.\nParabolic: 0 is a cone, 1 is a full parabola.\nHaack series: 0 is von Kármán (LD-Haack), 1/3 is LV-Haack.",
    len:
      {
        nose: "Length of the nose cone, not including its shoulder.",
        tube: "Length of the tube.",
        transition: "Length of the transition, not including its shoulders.",
        mount: "Length of the motor mount tube.",
        inner: "Length of the inner tube.",
        ring: "Thickness of the ring along the rocket’s axis.",
        bulkhead: "Thickness of the bulkhead along the rocket’s axis.",
        coupler: "Length of the coupler.",
        lug: "Length of the launch lug.",
        streamer: "Length of the streamer.",
        mass: "Length of the item along the rocket, used to place its balance point.",
        bump: "Length of the item along the rocket. It places the item’s balance point, tells a long box from a short one, and above Mach 1 sets how steep a streamlined shroud’s front is.",
      }[t] || "Length along the rocket’s axis.",
    dia:
      t === "chute"
        ? "Canopy diameter as given by the maker (the flat diameter for flat chutes)."
        : "Diameter of the nose cone’s base, normally the airframe’s outside diameter.",
    tipR: "Radius of the rounded tip of the nose cone. 0 is a sharp point.\n\nThe tip is a ball of this radius that blends into the nose’s shape, as most molded and turned noses have. Below about Mach 0.8 a rounded tip adds no drag; faster than that it adds drag, rising through Mach 1. A tip no rounder than the shape already is (an elliptical nose, for example) changes nothing. The nose keeps its length.\n\nOpenRocket and RockSim files have no place for it, so it’s saved in this app’s own data inside the file.",
    filled:
      "Tick for a solid nose cone (for example wood or foam). Otherwise it’s hollow, with the wall thickness given.",
    wall:
      t === "mount"
        ? "Wall thickness of the motor mount tube, used for its weight."
        : "Wall thickness, used for the part’s weight.",
    shLen: "Length of the shoulder that slides into the airframe. It adds weight but no drag.",
    sh1Len: "Length of the shoulder at the front of the transition. It adds weight but no drag.",
    sh2Len: "Length of the shoulder at the back of the transition. It adds weight but no drag.",
    dia1: "Diameter at the front of the transition.",
    dia2: "Diameter at the back of the transition.",
    mat:
      F.kind === "surf"
        ? "Fabric of the canopy or streamer, which sets its weight from its size."
        : F.kind === "line"
          ? "Shock cord material, which sets its weight from its length."
          : "The material, which sets the part’s weight from its size.",
    od:
      {
        tube: "Outside diameter of the tube.",
        mount: "Outside diameter of the motor mount tube.",
        inner: "Outside diameter of the inner tube.",
        lug: "Outside diameter of the launch lug.",
        ring: "Outside diameter of the centering ring.\n\n0 makes it fit inside the tube it sits in.",
        bulkhead: "Diameter of the bulkhead.\n\n0 makes it fit inside the tube it sits in.",
        coupler: "Outside diameter of the coupler.\n\n0 makes it fit inside the tube it sits in.",
      }[t] || "Outside diameter.",
    id_:
      t === "ring"
        ? "Diameter of the centering ring’s hole.\n\n0 makes it fit around the motor mount."
        : "Inside diameter of the launch lug.",
    isMount:
      "Tick when the motor fits directly in this airframe tube with no separate mount (a minimum-diameter rocket).",
    mmDelay:
      "The motor’s ejection delay, in seconds after burnout.\n\nLeave it blank for a plugged motor with no ejection charge (when an altimeter handles deployment).",
    delay:
      t === "mount"
        ? "The motor’s ejection delay, in seconds after burnout.\n\nLeave it blank for a plugged motor with no ejection charge (when an altimeter handles deployment)."
        : F.p && F.p.deploy === "launch"
          ? "Seconds after liftoff when it opens."
          : "Seconds after apogee when it opens. 0 opens it at apogee.",
    mmOverhang: "How far the motor sticks out past the aft end of the tube.",
    overhang: "How far the motor sticks out past the aft end of the mount.",
    n:
      t === "buttons"
        ? "How many rail buttons."
        : t === "fins"
          ? "Number of fins in this set, spaced evenly around the body."
          : "How many of these there are, one behind the other.",
    root: "Length of the fin where it joins the body.",
    tip: "Length of the fin’s outer edge.",
    span: "Height of the fin from the body to its tip.",
    sweep:
      "How far the tip’s leading edge sits behind the root’s leading edge. 0 gives a straight leading edge at right angles to the body.",
    t: "Thickness of the fins.",
    edge: "Shape of the fin in cross-section. Square: flat sides, square edges. Rounded: edges sanded round, front and back (for a fin rounded at the front and left square at the back, choose Rounded here and Square under Trailing edge). Airfoil: a streamlined section. Beveled: a flat fin with its leading and trailing edges tapered to a sharp edge. Double wedge: a diamond section, thickest in the middle. Round the whole edge: taking off only the corners leaves a good part of a square edge’s drag. Rounded and sharp edges have less drag than square ones, and above Mach 1 sharp edges (airfoil, beveled, double wedge) also keep more of their lift; the app counts square and rounded fins cautiously there. Saved .ork files record beveled and double-wedge fins as airfoil for OpenRocket, and this app keeps the exact type.\n\nThe fins' weight follows the section too: rounded edges take a little off the flat slab (about 1% on a fin 5% as thick as its chord), bevels take half their length times the thickness, a double wedge weighs half the slab and an airfoil two thirds. OpenRocket takes 0.99 for rounded and 0.85 for airfoil, so a file from it with airfoil fins and no weight override comes out a little lighter here.",
    edgeTE:
      "The trailing edge, when it isn’t the same as the leading edge. Leave it at Same as the leading edge for a fin shaped alike front and back.\n\nSquare or Rounded behind a sharp leading edge: the fin of many sounding rockets, and of a fin sanded to an airfoil or a bevel at the front and left blunt at the back. The blunt back adds base drag at every speed (a rounded one about 0.7 of a square one’s below Mach 1, the same from Mach 1), and above Mach 1 the fin keeps only its front’s share of the wave drag.\n\nTapered to a sharp edge behind a square or rounded leading edge: no base drag behind the fin; above Mach 1 the taper adds its own wave drag, set by the trailing-edge bevel length (0 for the usual fifth of the chord).\n\nOpenRocket and RockSim files have one edge type for the whole fin, so this is saved in this app’s own data inside the file; OpenRocket sees the leading edge’s type.",
    bevLE:
      "How far back from the leading edge the bevel runs, measured along the chord (the length of the tapered part, not its angle). Leave it at 0 for the usual bevel, a fifth of the chord.\n\nIt matters above about Mach 1: a short, steep bevel pushes the shock harder and adds wave drag (Ackeret's thin-airfoil theory), up to about what a square edge of the same thickness would cost. Below the speed of sound it changes nothing.\n\nOpenRocket and RockSim files have no place for it, so it's saved in this app's own data inside the file.",
    bevTE:
      "How far forward from the trailing edge the bevel runs, measured along the chord. Leave it at 0 for the usual bevel, a fifth of the chord.\n\nLike the leading-edge bevel, it matters above about Mach 1: a shorter bevel adds wave drag, up to about what a blunt trailing edge of the same thickness would cost.\n\nOpenRocket and RockSim files have no place for it, so it's saved in this app's own data inside the file.",
    ler: "The radius of the rounded front of a beveled or double-wedge fin, where the two faces meet: 0 for a knife edge. A fin sanded to a point usually keeps a small round there; RASAero calls it the LE radius.\n\nIt adds drag only above about Mach 0.9, where the air piles up against the round. Measure it as half the thickness of the edge where it stops tapering. It can be no more than half the fin's thickness; a fully round leading edge is the Rounded edge type.",
    cant: "Angle each fin is twisted to spin the rocket, in degrees. 0 for straight fins; the most it takes is 15° either way.",
    pts: `The fin outline as x, y pairs in ${LU}, one pair per line. x runs aft along the root and y outward from the body; the root lies along y = 0.\n\nStart at the root’s leading edge (0, 0) and go round the outline.`,
    pos: `Where this part sits, measured from the front or the aft end of ${F.parent ? "the " + F.parent.name : "the body"}. Choose which end in the box on the left.`,
    size: "Standard motor diameter this mount holds. It sets the mount tube’s inside size.",
    cluster:
      "How many motors this mount holds and how they’re arranged. Every motor has its own tube, and each tube’s weight counts.",
    sep: "Distance from the front of one to the front of the next.",
    cd: "Drag coefficient of the canopy: about 0.8 for flat chutes and 1.5 for dome or toroidal chutes. Use the maker’s figure if it gives one.",
    deploy:
      "When it opens: at apogee, by the motor’s ejection charge, at a set altitude on the way down (usually the main), or on a timer after liftoff.",
    alt: "Height above the pad where it opens on the way down.",
    release:
      "Tick this when the parachute is wrapped in a chute release (a Jolly Logic Chute Release, for one). The motor’s ejection charge puts the bundled chute out near apogee, the rocket comes down fast on the bundle, and the release lets the chute open at the opening altitude.\n\nWith it ticked, the motor charge firing while this chute is still closed is expected, and isn’t flagged unless the rocket is moving fast when it fires.",
    lines: "Number of shroud lines, used for the weight.",
    packLen: "Length of the packed chute, streamer or cord inside the airframe, used for its weight and balance point.",
    width: "Width of the streamer.",
    cordLen: "Length of the shock cord.",
    mass:
      t === "bump"
        ? "Weight of the item, such as a camera with its shroud. A fly-away rail guide’s weight is carried only up the rail."
        : "Weight of this item, such as an altimeter, battery, ballast or payload.",
    w: "How wide the item is, across the airflow.",
    end: "For a fairing with a straight middle: how long each tapered end is, front and back. Leave it at 0 for a shape that is tapered all the way, half to the front and half to the back.\n\nIt matters above Mach 1, where the drag depends on how steeply the front climbs to the item’s full height. A fairing 15 in long with ends under 1 in long has about eight times the drag there of one tapered all the way (measured on antenna fairings on a Cajun sounding rocket, NASA TM X-1771, Mach 2.3 to 4.6). Below Mach 1 it changes nothing.",
    kind: "1/8, 3/16, 1/4, 5/16, 3/8 or 1/2 Rod: a tube that slides over a launch rod of that size; it flies only from that rod, and its inside diameter must clear it. Choosing one gives the lug the usual size for that rod (a little over it) if it is too small for it or loose on it.\n\n1010 Rail or 1515 Rail: a solid slider shaped to ride in a rail's slot, as tall and as wide as that rail's button. It flies only from a rail of its own size; its drag is a long box's (Hoerner) on width × height.",
    ang: "Where around the body the item sits, in degrees from the top of the side view. One item can sit anywhere; the angle matters when there are several. Two alike on opposite sides (0° and 180°) balance each other; two on the same side add up.\n\nAn item on one side pulls the rocket off straight: its weight moves the CG off the centerline, so the motor’s push passes beside it, and its drag pulls back on that side. The fins work against both, so a small item gives a slight arc and a big one a strong turn.",
    h:
      t === "bump" && F.p.shape === "flyaway"
        ? "How far the fly-away rail guide’s cage stands out from the body all the way around. It is a clamp-on cage just above the fins that carries the rocket up a rail and falls away as the rocket leaves it: its weight and its drag (a blunt ring around the body, this thick) count only while the rocket is on the rail. A rocket with one needs no rail buttons or lugs."
        : "How far the item stands out from the body tube.",
  };
  if (k === "inertia") return T.dryInertia;
  if (k === "known" && !t && two)
    return "This stage’s weight ready to fly but without its motor, if you’ve weighed it. It replaces the total its parts add up to.\n\n0 uses the parts.";
  return T[k] || "";
}
/**
 * Shows a message in the pop-up info box (the one the "i" buttons open).
 * @param {string} title
 * @param {string} text
 */
export function showInfo(title, text) {
  document.getElementById("infolearn").hidden = true;
  document.getElementById("infottl").textContent = title || "";
  document.getElementById("infotxt").textContent = text || "";
  document.getElementById("infobox").hidden = false;
  document.getElementById("infook").focus();
}
/**
 * Start-up: what this module does when the app opens (called once, in order, from main.js).
 */
export function start() {
  document.addEventListener(
    "click",
    (e) => {
      const b = e.target.closest(".ib");
      if (!b) return;
      e.preventDefault();
      e.stopPropagation();
      document.getElementById("infottl").textContent = b.dataset.title || "";
      document.getElementById("infotxt").textContent = b.dataset.info || "";
      // a few key fields link to the chapter that explains them
      const lm = document.getElementById("infolearn"),
        ch = b.dataset.learn && learnChapters().find((c) => c.id === b.dataset.learn);
      lm.hidden = !ch;
      if (ch) {
        lm.textContent = `Learn more: ${ch.title} ›`;
        lm.dataset.ch = ch.id;
      }
      const m = document.getElementById("infobox");
      m.hidden = false;
      document.getElementById("infook").focus();
    },
    true,
  );
  (function () {
    const m = () => document.getElementById("infobox");
    document.addEventListener("click", (e) => {
      if (e.target.id === "infook" || e.target === m()) m().hidden = true;
      if (e.target.id === "infolearn") {
        m().hidden = true;
        learnOpen(e.target.dataset.ch);
      }
    });
    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape" && m() && !m().hidden) m().hidden = true;
    });
  })();
}
