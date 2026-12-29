/**
 * The rocket builder's fields: the inputs the editor shows for each kind of part, for the rocket as a whole and for
 * each stage, and the choices they offer (shapes, motor sizes, cluster layouts, deployment events).
 */
import { BLD, bldFind } from "./builder-ui.js";
import { BLD_BUMPS, BLD_BUTTONS, BLD_LUG_KINDS, bldOvOn, bldRailLug } from "./model.js";
import { REC_CONFIGS, REC_DEFAULTS, recAltimeters, recChutes, recManaged, recMotorDelay } from "./recovery-config.js";
import { FIN_EDGES, FIN_TE_EDGES } from "../core/units-and-fin-edges.js";
import { dragPhases } from "../files/drag-profile.js";
import { dragProfileFlown } from "../ui/drag-profile-ui.js";
/**
 * Nose and transition shapes offered: [shape, label].
 */
export const BLD_SHAPES = [
  ["ogive", "Ogive"],
  ["conical", "Conical"],
  ["ellipsoid", "Ellipsoid"],
  ["power", "Power series"],
  ["parabolic", "Parabolic"],
  ["haack", "Haack series"],
];
/**
 * Standard motor diameters, mm.
 */
export const BLD_SIZES = [13, 18, 24, 29, 38, 54, 75, 98, 111, 114, 152];
/**
 * Cluster layouts offered for a motor mount: [OpenRocket name, label].
 */
const BLD_CLUSTERS = [
  ["single", "Single"],
  ["double", "2 side by side"],
  ["3-row", "3 in a row"],
  ["3-ring", "3 in a ring"],
  ["4-ring", "4 in a ring"],
  ["4-row", "4 in a row"],
  ["3-star", "4 (3 around 1)"],
  ["5-ring", "5 in a ring"],
  ["4-star", "5 (4 around 1)"],
  ["6-ring", "6 in a ring"],
  ["5-star", "6 (5 around 1)"],
  ["6-star", "7 (6 around 1)"],
  ["9-star", "9 (8 around 1)"],
  ["9-grid", "9 in a square"],
];
/**
 * Deployment events offered for a recovery part: [event, label].
 */
const BLD_DEPLOY = [
  ["apogee", "At apogee"],
  ["ejection", "Motor ejection charge"],
  ["altitude", "At an altitude (main)"],
  ["launch", "On a timer after liftoff"],
];
/**
 * The fields a part shows in the editor: [key, label, kind, dimension or options].
 * @param {object} p part
 * @returns {Array[]}
 */
export function bldFields(p) {
  const posF = [["pos", "Position", "pos"]],
    layouts = BLD_CLUSTERS.some((c) => c[0] === (p.cluster || "single"))
      ? BLD_CLUSTERS
      : [...BLD_CLUSTERS, [p.cluster, `From file (${p.cluster})`]],
    // several one behind the other, for a part read from a file that has them (OpenRocket's instances)
    many =
      p.n >= 1
        ? [
            ["n", "How many", "int"],
            ["sep", "Spacing", "num", "len"],
          ]
        : [],
    kw = [
      ["known", "Weight", "ovr", "smass"],
      ...(bldOvOn(p, "known") ? [["knownAll", "Includes the parts attached to it", "check"]] : []),
      ...(p.cdo != null ? [["cdo", "Drag coefficient (Cd)", "ovr", "none"]] : []),
    ];
  /**
   * The material field of a part.
   */
  const mat = (k) => [["mat", "Material", k || "bulk"]];
  const param = ["power", "parabolic", "haack", "ogive"].includes(p.shape)
    ? [["param", "Shape parameter", "num", "none"]]
    : [];
  const dep = [
    [
      "deploy",
      "Opens",
      "sel",
      BLD_DEPLOY.some((d) => d[0] === p.deploy) ? BLD_DEPLOY : [...BLD_DEPLOY, [p.deploy, `From file (${p.deploy})`]],
    ],
    ...(p.deploy === "altitude"
      ? [
          ["alt", "Opening altitude", "num", "alt"],
          ...(p.type === "chute" ? [["release", "Held by a chute release", "check"]] : []),
        ]
      : p.deploy === "apogee"
        ? [["delay", "Delay after apogee", "num", "time"]]
        : p.deploy === "ejection"
          ? [["delay", "Delay after the charge", "num", "time"]]
          : p.deploy === "launch"
            ? [["delay", "Time after liftoff", "num", "time"]]
            : []),
  ];
  // a parachute whose opening comes from the recovery configuration (the Recovery row) shows its role instead
  const role = recManaged(BLD, p)
    ? recChutes(BLD).length > 1
      ? [
          [
            "role",
            "Role",
            "sel",
            [
              ["drogue", "Drogue"],
              ["main", "Main"],
            ],
          ],
        ]
      : []
    : dep;
  switch (p.type) {
    case "nose":
      return [
        ["name", "Name", "text"],
        ["shape", "Shape", "sel", BLD_SHAPES],
        ...param,
        ["len", "Length", "num", "len"],
        ["dia", "Base diameter", "num", "len"],
        ["tipR", "Tip radius", "num", "small"],
        ["filled", "Solid", "check"],
        ...(p.filled ? [] : [["wall", "Wall thickness", "num", "small"]]),
        ["shLen", "Shoulder length", "num", "len"],
        ...mat(),
        ...kw,
      ];
    case "tube":
      return [
        ["name", "Name", "text"],
        ["len", "Length", "num", "len"],
        ["od", "Outside diameter", "num", "len"],
        ["wall", "Wall thickness", "num", "small"],
        ["isMount", "This tube is the motor mount (minimum diameter)", "check"],
        ...(p.mm ? [["mmOverhang", "Motor overhang", "num", "small"]] : []),
        ...mat(),
        ...kw,
      ];
    case "transition":
      return [
        ["name", "Name", "text"],
        ["shape", "Shape", "sel", BLD_SHAPES.filter((s) => s[0] !== "ellipsoid")],
        ...param,
        ["len", "Length", "num", "len"],
        ["dia1", "Front diameter", "num", "len"],
        ["dia2", "Aft diameter", "num", "len"],
        ["wall", "Wall thickness", "num", "small"],
        ["sh1Len", "Front shoulder length", "num", "len"],
        ["sh2Len", "Aft shoulder length", "num", "len"],
        ...mat(),
        ...kw,
      ];
    case "fins":
      return [
        ["name", "Name", "text"],
        [
          "shape",
          "Shape",
          "sel",
          [
            ["trapezoid", "Trapezoid"],
            ["elliptical", "Elliptical"],
            ["freeform", "Free-form"],
          ],
        ],
        ["n", "Number of fins", "int"],
        ...(p.shape === "freeform"
          ? [["pts", "Outline points", "pts"]]
          : [
              ["root", "Root chord", "num", "len"],
              ...(p.shape === "trapezoid" ? [["tip", "Tip chord", "num", "len"]] : []),
              ["span", "Span (height)", "num", "len"],
              ...(p.shape === "trapezoid" ? [["sweep", "Leading-edge sweep", "num", "len"]] : []),
            ]),
        ["t", "Thickness", "num", "small"],
        ["edge", "Edges", "sel", FIN_EDGES],
        ["edgeTE", "Trailing edge", "sel", FIN_TE_EDGES],
        // bevel lengths: the leading one on a beveled fin; the trailing one where the trailing edge is a bevel (a
        // beveled fin's own, or a square or rounded fin tapered at the back)
        ...(p.edge === "beveled" ? [["bevLE", "Leading-edge bevel length", "num", "small"]] : []),
        ...((p.edge === "beveled" && !p.edgeTE) ||
        (p.edgeTE === "sharp" && (p.edge === "beveled" || p.edge === "square" || p.edge === "rounded"))
          ? [["bevTE", "Trailing-edge bevel length", "num", "small"]]
          : []),
        // a round on the front of a sharp section
        ...(p.edge === "beveled" || p.edge === "doublewedge" ? [["ler", "Leading-edge radius", "num", "small"]] : []),
        ["cant", "Cant angle", "num", "deg"],
        // the fin fillets (OpenRocket's fillet radius on each fin set): one value for every fin set, kept in the
        // rocket-wide settings and shown with each fin set; blank leaves a file's own
        ["finFillet", "Fin fillet radius (every fin set)", "num", "len"],
        ...posF,
        ...mat(),
        ...kw,
      ];
    case "mount": {
      const f = typeof bldFind === "function" ? bldFind(p.id) : null,
        upper = f && BLD && BLD.stages.length > 1 && f.si < BLD.stages.length - 1;
      return [
        ["name", "Name", "text"],
        ["size", "Motor size", "size"],
        ...(upper
          ? []
          : [
              [
                "ign",
                "Lights",
                "sel",
                [
                  ["automatic", "At liftoff"],
                  ["never", "Never (leave it empty this flight)"],
                  ...(["automatic", "never", "launch"].includes(p.ign || "automatic")
                    ? []
                    : [[p.ign, `From file (${p.ign})`]]),
                ],
              ],
              ...((p.ign || "automatic") !== "never"
                ? [["ignDelay", "Airstart: lights this long after liftoff", "num", "time"]]
                : []),
            ]),
        ["cluster", "Motors in this mount", "sel", layouts],
        ["od", "Tube outside diameter", "num", "small"],
        ["wall", "Tube wall", "num", "small"],
        ["len", "Length", "num", "len"],
        ["overhang", "Motor overhang", "num", "small"],
        ...posF,
        ...mat(),
        ...kw,
      ];
    }
    case "inner":
      return [
        ["name", "Name", "text"],
        ["od", "Outside diameter", "num", "small"],
        ["wall", "Wall thickness", "num", "small"],
        ["len", "Length", "num", "len"],
        // a cluster of plain tubes, from a file
        ...(p.cluster && p.cluster !== "single" ? [["cluster", "Tubes like this", "sel", layouts]] : []),
        ...posF,
        ...mat(),
        ...kw,
      ];
    case "ring":
      return [
        ["name", "Name", "text"],
        ["od", "Outside diameter", "num", "small"],
        ["id_", "Hole diameter", "num", "small"],
        ["len", "Thickness", "num", "small"],
        ...many,
        ...posF,
        ...mat(),
        ...kw,
      ];
    case "bulkhead":
      return [
        ["name", "Name", "text"],
        ["od", "Diameter", "num", "small"],
        ["len", "Thickness", "num", "small"],
        ...many,
        ...posF,
        ...mat(),
        ...kw,
      ];
    case "coupler":
      return [
        ["name", "Name", "text"],
        ["len", "Length", "num", "len"],
        ["od", "Outside diameter", "num", "small"],
        ["wall", "Wall thickness", "num", "small"],
        ...posF,
        ...mat(),
        ...kw,
      ];
    case "lug":
      return [
        ["name", "Name", "text"],
        ["kind", "Lug type", "sel", BLD_LUG_KINDS],
        // a rod lug is a tube; a rail lug is a solid slider (its height and width start as the rail's button's)
        ...(bldRailLug(p)
          ? [
              ["od", "Height above the body", "num", "small"],
              ["w", "Width", "num", "small"],
            ]
          : [
              ["od", "Outside diameter", "num", "small"],
              ["id_", "Inside diameter", "num", "small"],
            ]),
        ["len", "Length", "num", "len"],
        ...many,
        ...posF,
        ...mat(),
        ...kw,
      ];
    case "buttons":
      return [
        ["name", "Name", "text"],
        [
          "size",
          "Button size",
          "sel",
          [
            ...Object.entries(BLD_BUTTONS).map(([k, v]) => [k, v.label]),
            ...(p.size === "custom" ? [["custom", "From file"]] : []),
          ],
        ],
        ["n", "How many", "int"],
        ["sep", "Spacing", "num", "len"],
        ...posF,
        ...kw,
      ];
    case "chute":
      return [
        ["name", "Name", "text"],
        ["dia", "Diameter", "num", "len"],
        ["cd", "Drag coefficient", "num", "none"],
        ...role,
        ["lines", "Shroud lines", "int"],
        ["packLen", "Packed length", "num", "small"],
        ...posF,
        ...mat("surf"),
        ...kw,
      ];
    case "streamer":
      return [
        ["name", "Name", "text"],
        ["len", "Length", "num", "len"],
        ["width", "Width", "num", "small"],
        ...role,
        ["packLen", "Packed length", "num", "small"],
        ...posF,
        ...mat("surf"),
        ...kw,
      ];
    case "cord":
      return [
        ["name", "Name", "text"],
        ["cordLen", "Cord length", "num", "alt"],
        ["mat", "Cord", "line"],
        ["packLen", "Packed length", "num", "small"],
        ...posF,
        ...kw,
      ];
    case "mass":
      return [["name", "Name", "text"], ["mass", "Weight", "num", "smass"], ["len", "Length", "num", "small"], ...posF];
    case "bump":
      return [
        ["name", "Name", "text"],
        // a fly-away rail guide is its own part in the add list (kept as this shape), so it has no shape to choose
        ...(p.shape === "flyaway" ? [] : [["shape", "Shape", "sel", BLD_BUMPS]]),
        // a fly-away rail guide goes all the way around the body, so it has no width or angle
        ...(p.shape === "flyaway" ? [] : [["w", "Width", "num", "small"]]),
        ["h", p.shape === "flyaway" ? "Thickness around the body" : "Height above the body", "num", "small"],
        ["len", "Length", "num", "small"],
        // a streamlined shape's tapered ends, where they are shorter than half of it (0: half each)
        ...(p.shape === "faired" ? [["end", "Length of each tapered end (0 = half)", "num", "small"]] : []),
        ["mass", "Weight", "num", "smass"],
        ...(p.shape === "flyaway" ? [] : [["ang", "Angle around the body", "num", "deg"]]),
        ...posF,
      ];
    case "raw":
      return [["name", "Name", "text"], ...posF];
  }
  return [];
}
/**
 * The fields of the rocket itself: name, finish, inertia, drag adjustments (the Whole Rocket row), and its recovery
 * (the Recovery row).
 * @param {"main"|"rec"} [part] only the Whole Rocket row's fields, or only the Recovery row's; both when left out
 * @returns {Array[]}
 */
export function bldRootFields(part) {
  if (part === "rec") return bldRecFields();
  const two = BLD.stages.length > 1,
    s0 = BLD.stages[0],
    phases = dragPhases(BLD.stages.length);
  return [
    ["name", "Rocket name", "text"],
    ["finish", "Surface finish", "finish"],
    ...(BLD.settings.finish === "custom" ? [["finishUm", "Roughness (µm)", "num", "none", BLD.settings]] : []),
    ...(two
      ? []
      : [
          ["known", "Weight without motor", "ovr", "mass", s0],
          ["knownCg", "CG without motor, from the nose tip", "ovr", "len", s0],
          ["dryInertia", "Turning inertia about the CG", "ovr", "moi", BLD.settings],
        ]),
    // a single-stage rocket's whole drag here; a staged rocket's, one block for each airframe it flies as, below
    ...(two ? [] : [["cdOverride", "Drag coefficient (Cd)", "ovr", "none", BLD.settings]]),
    ["otherCd", "Other drag (ΔCd)", "num", "none", BLD.settings],
    [
      "blMode",
      "Boundary layer",
      "sel",
      null,
      BLD.settings,
      [
        ["turb", "Turbulent (typical)"],
        ["natural", "Natural transition (very smooth, no joints near the nose)"],
      ],
    ],
    // the fields above that a whole-airframe Cd leaves out
    ...(part !== "rec" && phases.some((ph) => dragProfileFlown(ph.slot) || bldOvOn(BLD.settings, "cdOverride" + ph.sfx))
      ? [
          [
            "!",
            two
              ? "A fixed Cd or an imported drag profile is that airframe’s whole drag: Surface finish, Other drag and Boundary layer don’t change that part of the flight."
              : `${dragProfileFlown() ? "The imported drag profile" : "Your fixed Cd"} is the whole rocket’s drag: Surface finish, Other drag and Boundary layer don’t change the flight while it is used.`,
          ],
        ]
      : []),
    // the whole-airframe drag: a fixed Cd and an imported profile (ui/drag-profile-ui.js) for each airframe the rocket
    // flies as, in the order they fly
    ...(part === "rec"
      ? []
      : phases.flatMap((ph) => [
          ...(two
            ? [
                ["#", ph.head],
                ["cdOverride" + ph.sfx, "Drag coefficient (Cd)", "ovr", "none", BLD.settings],
              ]
            : []),
          ["@", String(ph.slot)],
        ])),
    ...(part === "main" ? [] : bldRecFields()),
  ];
}
/**
 * The Recovery row's fields: how the parachutes are deployed (motor ejection, one altimeter, two
 * altimeters; a chute release with any of them), then the recovery hardware (the altimeter bay, for its static ports,
 * and the main's rated load). See recovery-config.js.
 * @returns {Array[]}
 */
function bldRecFields() {
  const S = BLD.settings,
    cfg = S.recCfg || "custom",
    n = recChutes(BLD).length,
    solo = (S.recSolo ?? REC_DEFAULTS.recSolo) === "main",
    alti = cfg === "one" || cfg === "two",
    mainCharge = alti && (n > 1 || solo),
    ej = recMotorDelay(BLD),
    held = S.crOn ? (n > 1 ? "main" : "parachute") : "",
    A = recAltimeters();
  /** one altimeter's fields under its own heading; who: "" or " 1" / " 2" */
  const one = (k, who) => [
    ["#", `Altimeter${who}`],
    [`${k}Model`, "Model", "sel", null, S, A],
    [`${k}Apo`, "Apogee charge, seconds after apogee", "num", "time", S],
    ...(mainCharge ? [[`${k}Main`, "Main charge height", "num", "alt", S]] : []),
  ];
  const motorNote =
    cfg === "motor"
      ? ej == null
        ? "The motor is plugged, so no charge fires. Choose a delay under Motor Settings on the Motor tab."
        : `The motor’s ejection charge fires ${+ej.toFixed(1)} s after burnout (Motor Settings, on the Motor tab).`
      : ej == null
        ? `Motor ejection charge: plugged, so nothing backs the altimeter${cfg === "two" ? "s" : ""} up (Motor Settings, on the Motor tab).`
        : `Motor ejection charge: kept as a backup, ${+ej.toFixed(1)} s after burnout (Motor Settings, on the Motor tab).`;
  return [
    ["recCfg", "Deployment", "sel", null, S, REC_CONFIGS],
    ...(cfg === "custom"
      ? [["!", "Each parachute opens on its own setting: select a parachute in the Design Tree to change it."]]
      : [
          // one parachute and an altimeter: at the apogee charge, or (no drogue) at the main charge
          ...(alti && n === 1
            ? [
                [
                  "recSolo",
                  "The parachute opens",
                  "sel",
                  null,
                  S,
                  [
                    ["apogee", "At the apogee charge"],
                    ["main", "At the main charge (no drogue)"],
                  ],
                ],
              ]
            : []),
          ["!", motorNote],
          ...(cfg === "one" ? one("a1", "") : cfg === "two" ? [...one("a1", " 1"), ...one("a2", " 2")] : []),
          ["#", "Chute release"],
          ["crOn", `A chute release holds the ${n > 1 ? "main" : "parachute"} closed`, "check", null, S],
          ...(S.crOn ? [["crAlt", `It opens the ${held} at`, "num", "alt", S]] : []),
        ]),
    ["#", "Recovery hardware"],
    ["bayDia", "Altimeter bay inside diameter", "num", "len", S],
    ["bayLen", "Altimeter bay length", "num", "len", S],
    ["mainRating", "Main chute and harness rated load", "num", "force", S],
  ];
}
/**
 * The fields of a stage: name, separation and ignition settings.
 * @param {object} st stage
 * @param {number} si its index
 * @returns {Array[]}
 */
export function bldStageFields(st, si) {
  const n = BLD.stages.length,
    upper = n > 1 && si < n - 1,
    below = si < n - 1 ? BLD.stages[si + 1].name || "the stage below" : "";
  return [
    ["name", "Name", "text"],
    ...(upper ? [["ignDelay", `Lights after ${below.toLowerCase()} burnout`, "num", "time"]] : []),
    ...(si > 0 ? [["sepDelay", "Separates after its motor burns out", "num", "time"]] : []),
    ["known", "Weight without motor", "ovr", "mass"],
    [
      "knownCg",
      si === 0 ? "CG without motor, from the nose tip" : "CG without motor, from its front end",
      "ovr",
      "len",
    ],
    [
      "inertia",
      "Turning inertia about the CG",
      "ovr",
      "moi",
      BLD.settings,
      si === 0 ? "dryInertia" : n === 3 && si === 2 ? "s1DryInertia" : "bDryInertia",
    ],
  ];
}
