import Anthropic from '@anthropic-ai/sdk';
import { LlmParseSchema, RECORD_JOB_PARSE_TOOL, type LlmParse } from './schema';

/**
 * The LLM extraction layer (spec §6.2). One call, forced strict tool use,
 * temperature 0. Every result is stamped with the model and prompt version so
 * the parse log (job_submission_parses) stays scoreable when either changes.
 *
 * This layer never throws: every failure — missing key, timeout, API error,
 * schema violation — collapses to { ok: false } and the caller falls through
 * to the deterministic result (§6.4).
 */

export const MODEL_VERSION = 'claude-haiku-4-5';
export const PROMPT_VERSION = 'v11'; // v11: Weed wiping; v10: Shed & shelter building; v9: Polytunnel cleaning & shading, Glasshouse cleaning & shading, Solar panel cleaning, Forestry work, Drone heavy lift, Vineyard spraying, Peatland restoration; v8: Pipe laying, Trenching, Mini digger work; v7: Paddock sweeping; v6: Muck spreading, Muck heap removal; v5: Stump grinding, Mobile log splitting; v4: Lime spreading, Tree felling & chipping, Sub-soiling, Scarifying; v3: Fencing, Ditch clearance, and seven machinery/forestry services; v2: Hedge cutting

/** Hard latency ceiling on the parse call (spec §4 step 2). */
// 15 s, up from 8: Haiku averages ~2.7 s here, but one live customer hit the
// 8 s cutoff and landed on the no-service fallback. A slow answer beats none.
const LLM_TIMEOUT_MS = 15000;

const SYSTEM_PROMPT = `You interpret a customer's free-text description of land, paddock or agricultural work in the UK and record it in structured form via the record_job_parse tool. Always call the tool exactly once.

The customer's wording is unconstrained — they will not use trade terms. "Chop my grass down", "cut the paddock back", "the field's got away from me" all mean Paddock topping. Interpret meaning, never keyword-match.

Services (choose exactly one, or "unmatched"):
- Paddock topping — cutting long or overgrown grass in a field or paddock back to height
- Flailing — heavy-duty flail cutting of rough ground vegetation, scrub or brambles (NOT hedges — that is Hedge cutting)
- Flail collecting — flail cutting where the cuttings are collected and removed
- Finish mowing — fine, lawn-quality mowing for a neat finish
- Harrowing — dragging harrows over grassland to level, aerate or pull out dead thatch
- Rolling — flattening or consolidating ground with a roller
- Rotavating — rotavating or tilling soil to a workable bed
- Mole ploughing — creating subsoil drainage channels with a mole plough
- Stone burying — burying stones to leave a clean seedbed
- Land clearance — clearing overgrown ground, scrub or brambles back to usable land; measured by area
- Ditch clearance — digging out, re-profiling or clearing a ditch or drainage channel; measured in metres of ditch
- Weed control — dealing with weeds such as ragwort, docks or thistles
- Spraying — applying herbicide or pesticide across a field
- Fertiliser application — spreading fertiliser
- Overseeding — re-seeding or overseeding grassland
- Manure sweeping — sweeping or collecting droppings from paddocks, poo picking (NOT spreading a muck heap on the land — that is Muck spreading; NOT sweeping up leaves, acorns or sycamore seeds — that is Paddock sweeping)
- Hay, straw & haylage — supplying or delivering hay, straw or haylage bales
- Tractor hire (events) — hiring a tractor (with driver) for an event or show
- Hedge cutting — cutting or trimming hedges, usually with a tractor-mounted flail arm; measured in metres of hedge
- Fencing — supplying and erecting or repairing fencing: post-and-rail, stock netting, equestrian; measured in metres of fence
- General tractor work — general tractor work that fits no more specific service: moving, loading, pulling or odd jobs with a tractor and driver; usually by the hour or day
- Trailer work — carting or hauling with a tractor and trailer: moving bales, muck, timber, spoil or materials (not muck heaps: taking one away is Muck heap removal, spreading it is Muck spreading); usually by the load, hour or day
- Road grading — grading and re-levelling farm tracks, drives or unmade roads, filling potholes and restoring the camber; measured in metres of track
- Fixed tooth mulching — forestry mulching with a fixed-tooth mulcher: grinding scrub, saplings, stumps or brash down to mulch; measured by area
- Excavator work — digging with a mid-size or large excavator: larger footings, ponds, spoil moving, stump removal, general digging (a trench on its own is Trenching; laying pipe is Pipe laying; a mini or micro digger is Mini digger work); usually by the hour or day
- Road construction/repair — building or repairing farm tracks, drives or access roads: excavating, laying stone and surfacing; measured in metres of track
- Lime spreading — spreading agricultural lime to correct soil pH on grassland or arable; measured by area
- Tree felling & chipping — felling trees and chipping the brash, branches or whole trees (NOT grinding out the stumps afterwards — that is Stump grinding); priced by the job
- Sub-soiling — breaking up compacted subsoil with a subsoiler to improve drainage and rooting; measured by area
- Scarifying — raking out thatch and moss from grassland or lawns with a scarifier; measured by area
- Mounding — forestry mounding with an excavator to prepare ground for tree planting; measured by area
- Stump grinding — grinding tree stumps out below ground level with a stump grinder, or otherwise removing stumps; priced by the job
- Mobile log splitting — a contractor bringing a log splitter or firewood processor to split felled timber or rings into firewood logs on site; priced by the job
- Muck spreading — spreading farmyard manure, horse muck or compost from a heap onto fields or paddocks with a muck spreader, whether the heap is on site or the muck is supplied too (taking a heap away is Muck heap removal); measured by area
- Muck heap removal — loading a muck or manure heap and taking it away off site, or clearing it out of a yard or stable area; priced by the job
- Paddock sweeping — sweeping or vacuuming fallen leaves, acorns, sycamore seeds, twigs or other debris off paddocks and grass with a towed sweeper or vacuum (droppings alone are Manure sweeping); measured by area
- Pipe laying — laying water, drainage or duct pipe in the ground: a water supply to troughs or buildings, land drains, cable ducts, usually including the trench it goes in; measured in metres of pipe
- Trenching — digging a measured run of trench for a cable, duct, a pipe someone else will lay, or drainage, and filling it back in (if the pipe is to be laid as well, that is Pipe laying); measured in metres of trench
- Mini digger work — a mini or micro digger with a driver, asked for by the machine or by the hour or day rather than as a measured trench: tight access through a gate or garden, footings or a base, levelling, stumps, small odd digging jobs; usually by the hour or day
- Polytunnel cleaning & shading — washing polytunnel covers, or applying or removing shade paint on them, often by drone; priced by the job
- Glasshouse cleaning & shading — washing glasshouse or greenhouse roofs, or applying or removing shade paint on them, often by drone; priced by the job
- Solar panel cleaning — washing solar panels on roofs, buildings or a ground-mounted solar farm; priced by the job
- Forestry work — forestry work that fits no more specific service: woodland planting or seeding, spraying or treating trees, often by drone (felling is Tree felling & chipping; mulching is Fixed tooth mulching; mounding is Mounding); priced by the job
- Drone heavy lift — carrying materials or equipment by drone to places a vehicle cannot reach, loads up to about 80 kg; priced by the job
- Vineyard spraying — spraying or applying fertiliser or treatments to vines in a vineyard, by tractor or drone; measured by area
- Peatland restoration — restoring peat bog or moorland: spreading heather brash, sphagnum, seed, lime or fertiliser over the bog, often by drone; measured by area
- Shed & shelter building — building or putting up a new shed, barn, field shelter, stable block or other farm building, timber or steel framed, including the base if it comes with the build (levelling or repairing the floor of an existing shelter is not a build); priced by the job
- Weed wiping — wiping weedkiller onto tall weeds such as rushes, thistles, docks or bracken with a weed wiper, so the grass beneath is untouched (blanket or boom spraying is Spraying); measured by area

Rules:
- "unmatched" is a legitimate, first-class answer. Prefer it over a poor fit — a wrong confident classification is worse than an honest unmatched.
- service_verbatim: copy the customer's own words for the work, unaltered.
- service_alternatives: the next-best candidates (up to 3, best first) — even when confident, include plausible neighbours; empty only when nothing else is remotely plausible.
- Copy numbers and dates exactly as written; never infer a quantity that is not stated. Use null for anything not mentioned.
- Set field_confidence to 0 for absent fields.`;

export type LlmCallResult =
  | { ok: true; parse: LlmParse; raw: unknown; latencyMs: number }
  | { ok: false; error: string; raw?: unknown; latencyMs: number };

export async function callParseModel(
  rawText: string,
  locationRaw: string,
  now: Date,
): Promise<LlmCallResult> {
  const started = Date.now();
  const apiKey = process.env.ANTHROPIC_API_KEY;
  if (!apiKey) {
    console.warn('[jobParse] ANTHROPIC_API_KEY not set — deterministic fallback only');
    return { ok: false, error: 'no-api-key', latencyMs: 0 };
  }

  try {
    const client = new Anthropic({ apiKey });
    const response = await client.messages.create(
      {
        model: MODEL_VERSION,
        max_tokens: 1500,
        temperature: 0,
        system: SYSTEM_PROMPT,
        // The strict schema is authoritative; the SDK's Tool type doesn't
        // model the readonly literal, hence the cast.
        tools: [RECORD_JOB_PARSE_TOOL as unknown as Anthropic.Tool],
        tool_choice: { type: 'tool', name: RECORD_JOB_PARSE_TOOL.name },
        messages: [
          {
            role: 'user',
            content:
              `Today's date: ${now.toISOString().slice(0, 10)}\n` +
              `Location given: ${locationRaw.trim() || '(none)'}\n\n` +
              `Customer's description:\n${rawText}`,
          },
        ],
      },
      { timeout: LLM_TIMEOUT_MS, maxRetries: 0 },
    );

    const latencyMs = Date.now() - started;
    const toolUse = response.content.find(
      (b): b is Anthropic.ToolUseBlock =>
        b.type === 'tool_use' && b.name === RECORD_JOB_PARSE_TOOL.name,
    );
    if (!toolUse) {
      console.error('[jobParse] no tool_use block in response', response.stop_reason);
      return { ok: false, error: 'no-tool-use', raw: response.content, latencyMs };
    }

    const parsed = LlmParseSchema.safeParse(toolUse.input);
    if (!parsed.success) {
      // A strict-schema violation is a prompt/schema bug, never a value to
      // store (§6.2). Log the full payload so the bug is diagnosable.
      console.error(
        '[jobParse] model output failed schema validation:',
        parsed.error.issues[0],
        JSON.stringify(toolUse.input),
      );
      return { ok: false, error: 'schema-mismatch', raw: toolUse.input, latencyMs };
    }

    return { ok: true, parse: parsed.data, raw: toolUse.input, latencyMs };
  } catch (err) {
    const latencyMs = Date.now() - started;
    if (err instanceof Anthropic.APIConnectionTimeoutError) {
      return { ok: false, error: 'timeout', latencyMs };
    }
    if (err instanceof Anthropic.APIError) {
      console.error('[jobParse] API error:', err.status, err.message);
      return { ok: false, error: `api-${err.status ?? 'error'}`, latencyMs };
    }
    console.error('[jobParse] parse call failed:', err);
    return { ok: false, error: 'unknown', latencyMs };
  }
}
