'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  FUEL_PRICE,
  LABOUR_RATE,
  LOADS,
  MACHINES,
  NAAC_FUEL_BASIS,
  OPERATIONS,
  RV,
  TRACTOR_HIRE_PER_HOUR,
  operationById,
  tractorRvClass,
  type Machine,
} from '@/lib/info/costData';
import { fuelFromPerHa, fuelFromPower, operationCost, ownershipPerHour, remainingValue, workRate } from '@/lib/info/costMaths';
import { surchargePerHa } from '@/lib/info/costModel';
import { ACRES_PER_HA } from '@/lib/info/sprayMaths';
import { money } from '@/lib/info/costMaths';
import { NumInput } from './NumInput';
import { TractorFuel, tractorLph, type TractorPick } from './TractorFuel';
import { ownerFuelAction, type OwnerFigures } from './fuelActions';
import { engineHp, shareForLoad, tractorById } from '@/lib/info/tractors';
import type { RunRate } from './actions';
import c from '../calc.module.css';
import css from './cost.module.css';

const KW_PER_HP = 0.7457;
const GROUPS = [...new Set(OPERATIONS.map((o) => o.group))];


type Owned = { price: number; years: number; hoursPerYear: number; resale: number | null };

/**
 * One operation, costed per hour, hectare and acre. Defaults from
 * src/lib/info/costData.ts; sums from costMaths.ts.
 */
const RUN_TASK: Record<string, RunRate['task']> = { sprayArable: 'spray', sprayGrass: 'spray', fert: 'fertiliser', drill: 'seed', directDrill: 'seed', grassSeed: 'seed' };

export function OperationCost({
  onUse,
  runs,
  signedIn,
}: {
  onUse: (opId: string, variablePerHa: number, fixedPerHa: number) => void;
  runs: RunRate[];
  signedIn: boolean;
}) {
  const [opId, setOpId] = useState('mow');
  const op = operationById(opId)!;
  const machine: Machine | undefined = op.machine ? MACHINES[op.machine] : undefined;

  const [rateMode, setRateMode] = useState<'given' | 'width'>(op.haPerHour ? 'given' : 'width');
  const [haPerHour, setHaPerHour] = useState(op.haPerHour?.value ?? 0);
  const [width, setWidth] = useState(op.widthM ?? 0);
  const [speed, setSpeed] = useState(machine?.speed?.[1] ?? 0);
  const [eff, setEff] = useState(machine?.fe?.[1] ?? 75);

  // Your tractor first: the general figures overstate small kit (a 4066M mowing: ASABE 11 L/h, its owner 2.7 to 3).
  const [fuelMode, setFuelMode] = useState<'tractor' | 'perHa' | 'power'>('tractor');
  const [pick, setPickRaw] = useState<TractorPick>({ id: '', otherName: '', share: shareForLoad(op.load), economy: false, own: 0 });
  const [owners, setOwners] = useState<OwnerFigures>({ byOp: {}, mine: {} });
  const [fuelLHa, setFuelLHa] = useState(op.fuelLHa?.value ?? 0);
  /** Engine hp, for the resale curve. */
  const [hp, setHp] = useState(120);
  /** PTO hp, for ASABE's fuel sum: a different figure from the engine's. */
  const [ptoHp, setPtoHp] = useState(100);
  const setPick = (p: TractorPick) => {
    const t = tractorById(p.id);
    if (t && p.id !== pick.id) setHp(engineHp(t));
    setPickRaw(p);
  };
  // Bumped after a report is saved, to fetch the owners' figures again.
  const [ownersRev, setOwnersRev] = useState(0);
  useEffect(() => {
    // A slow reply for the last tractor must not land on this one.
    let live = true;
    setOwners({ byOp: {}, mine: {} });
    if (!tractorById(pick.id)) return;
    ownerFuelAction(pick.id)
      .then((o) => live && setOwners(o))
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [pick.id, ownersRev]);
  const loadOwners = useCallback(() => setOwnersRev((n) => n + 1), []);
  const [load, setLoad] = useState<(typeof LOADS)[number]['id']>(op.load);
  const [fuelPence, setFuelPence] = useState(Math.round(FUEL_PRICE.value * 1000) / 10);

  const [labour, setLabour] = useState(LABOUR_RATE.value);
  const [labourExtra, setLabourExtra] = useState(0);

  const [tractorMode, setTractorMode] = useState<'own' | 'hire' | 'none'>('own');
  const [tractor, setTractor] = useState<Owned>({ price: 0, years: 10, hoursPerYear: 500, resale: null });
  const [implement, setImplement] = useState<Owned>({ price: 0, years: 10, hoursPerYear: 100, resale: null });
  const [interestPct, setInterestPct] = useState(0);
  const [insurancePct, setInsurancePct] = useState(0);
  const [implRepairPct, setImplRepairPct] = useState(0);
  const [bales, setBales] = useState(0);

  const pickOp = (id: string) => {
    const o = operationById(id)!;
    const m: Machine | undefined = o.machine ? MACHINES[o.machine] : undefined;
    setOpId(id);
    setRateMode(o.haPerHour ? 'given' : 'width');
    setHaPerHour(o.haPerHour?.value ?? 0);
    setWidth(o.widthM ?? 0);
    setSpeed(m?.speed?.[1] ?? 0);
    setEff(m?.fe?.[1] ?? 75);
    setFuelMode((m) => (m === 'perHa' && !o.fuelLHa ? 'tractor' : m));
    // A figure for one job is not a figure for the next.
    setPickRaw((p) => ({ ...p, share: shareForLoad(o.load), own: 0 }));
    setFuelLHa(o.fuelLHa?.value ?? 0);
    setLoad(o.load);
  };

  const r = useMemo(() => {
    const rate = rateMode === 'given' ? (haPerHour > 0 ? haPerHour : null) : workRate(width, speed, eff / 100);
    if (!rate) return null;
    const fuelPrice = fuelPence / 100;
    const fromTractor = fuelMode === 'tractor' ? tractorLph(pick, owners.byOp[opId]) : null;
    const lph =
      fuelMode === 'tractor'
        ? (fromTractor?.lph ?? null)
        : fuelMode === 'perHa'
          ? fuelFromPerHa(fuelLHa, rate)
          : fuelFromPower(ptoHp * KW_PER_HP, LOADS.find((l) => l.id === load)!.x);
    if (lph === null) return null;

    const ownTractor = (() => {
      if (tractorMode !== 'own' || !(tractor.price > 0)) return null;
      const rv = remainingValue(RV[tractorRvClass(hp)], tractor.years, tractor.hoursPerYear) ?? 0;
      const m = MACHINES.tractor4wd;
      return ownershipPerHour({
        price: tractor.price,
        resale: tractor.resale ?? tractor.price * rv,
        years: tractor.years,
        hoursPerYear: tractor.hoursPerYear,
        interestPct,
        insurancePct,
        repairs: { rf1: m.rf1, rf2: m.rf2 },
      });
    })();
    const ownImpl = (() => {
      if (!(implement.price > 0)) return null;
      const rv = machine ? (remainingValue(RV[machine.rv], implement.years, implement.hoursPerYear) ?? 0) : 0;
      return ownershipPerHour({
        price: implement.price,
        resale: implement.resale ?? implement.price * rv,
        years: implement.years,
        hoursPerYear: implement.hoursPerYear,
        interestPct,
        insurancePct,
        repairs: machine ? { rf1: machine.rf1, rf2: machine.rf2 } : { pctPerYear: implRepairPct },
      });
    })();
    // A hired tractor comes with its driver and its fuel is ours; hire is paid by the hour, so it is a running cost.
    const cost = operationCost({
      haPerHour: rate,
      fuelLPerHour: lph,
      fuelPricePerL: fuelPrice,
      labourPerHour: tractorMode === 'hire' ? 0 : labour,
      labourExtraPct: labourExtra,
      tractor: ownTractor,
      implement: ownImpl,
      hirePerHour: tractorMode === 'hire' ? TRACTOR_HIRE_PER_HOUR.value : 0,
    });
    if (!cost) return null;
    const contractor = op.contractor?.value;
    const surcharge = surchargePerHa(op, fuelPrice);
    return { rate, lph, cost, contractor, surcharge, ownTractor, ownImpl };
  }, [rateMode, haPerHour, width, speed, eff, fuelMode, pick, owners, opId, fuelLHa, hp, ptoHp, load, fuelPence, labour, labourExtra, tractorMode, tractor, implement, interestPct, insurancePct, implRepairPct, machine, op]);

  const fixedTractorRv = remainingValue(RV[tractorRvClass(hp)], tractor.years, tractor.hoursPerYear);
  const implRv = machine ? remainingValue(RV[machine.rv], implement.years, implement.hoursPerYear) : null;

  return (
    <section className={c.calc} id="job">
      <h2 className={c.calcTitle}>What a job costs you</h2>
      <p className={c.calcLede}>
        Pick the job. The work rate and fuel start from published figures; put in your own machine and the price you paid and it costs the hour, the
        hectare and the acre.
      </p>

      <div className={c.fields}>
        <label className={c.field} style={{ gridColumn: '1 / -1' }}>
          <span>Job</span>
          <span className={c.inputRow}>
            <select style={{ flex: 1, borderLeft: 0 }} value={opId} onChange={(e) => pickOp(e.target.value)}>
              {GROUPS.map((g) => (
                <optgroup key={g} label={g}>
                  {OPERATIONS.filter((o) => o.group === g).map((o) => (
                    <option key={o.id} value={o.id}>
                      {o.label}
                    </option>
                  ))}
                </optgroup>
              ))}
            </select>
          </span>
        </label>
      </div>

      <h3 className={css.sub}>Work rate</h3>
      <div className={css.seg} role="group" aria-label="Work rate from">
        <button type="button" aria-pressed={rateMode === 'given'} onClick={() => setRateMode('given')}>
          Hectares an hour
        </button>
        <button type="button" aria-pressed={rateMode === 'width'} onClick={() => setRateMode('width')}>
          From width and speed
        </button>
      </div>
      <div className={c.fields}>
        {rateMode === 'given' ? (
          <label className={c.field}>
            <span>Work rate</span>
            <span className={c.inputRow}>
              <NumInput value={haPerHour} onChange={setHaPerHour} label="Hectares an hour" />
              <span className={c.unit}>ha/hour</span>
            </span>
          </label>
        ) : (
          <>
            <label className={c.field}>
              <span>Working width</span>
              <span className={c.inputRow}>
                <NumInput value={width} onChange={setWidth} label="Working width" />
                <span className={c.unit}>m</span>
              </span>
            </label>
            <label className={c.field}>
              <span>Speed</span>
              <span className={c.inputRow}>
                <NumInput value={speed} onChange={setSpeed} label="Speed" />
                <span className={c.unit}>km/h</span>
              </span>
            </label>
            <label className={c.field}>
              <span>Time actually working</span>
              <span className={c.inputRow}>
                <NumInput value={eff} onChange={setEff} label="Field efficiency" digits={0} />
                <span className={c.unit}>%</span>
              </span>
            </label>
          </>
        )}
      </div>
      <p className={c.fine}>
        {rateMode === 'given' && op.haPerHour
          ? `The SAC handbook’s figure for this job${op.widthM ? ` with a ${op.widthM} m machine` : ''}.`
          : machine?.fe
            ? `ASABE’s typical ${machine.label.toLowerCase()}: ${machine.speed?.[1]} km/h, working ${machine.fe[1]}% of the time (${machine.fe[0]} to ${machine.fe[2]}%). Turning, filling and unblocking take the rest.`
            : 'Time working is the share of the hour spent actually doing the job, after turning, filling and unblocking.'}
      </p>

      {(() => {
        const mine = runs.find((r) => r.task === RUN_TASK[opId]);
        if (!mine || !(mine.hours > 0)) return null;
        const rate = mine.ha / mine.hours;
        return (
          <p className={css.mine}>
            Your coverage maps: {mine.runs} {mine.runs === 1 ? 'run' : 'runs'} in the last year averaged <strong>{rate.toFixed(2)} ha an hour</strong> (
            {(rate * ACRES_PER_HA).toFixed(1)} acres).{' '}
            <button
              type="button"
              className={css.linkBtn}
              onClick={() => {
                setRateMode('given');
                setHaPerHour(Math.round(rate * 100) / 100);
              }}
            >
              Use it
            </button>
          </p>
        );
      })()}

      <h3 className={css.sub}>Fuel</h3>
      <div className={css.seg} role="group" aria-label="Fuel from">
        <button type="button" aria-pressed={fuelMode === 'tractor'} onClick={() => setFuelMode('tractor')}>
          Your tractor
        </button>
        <button type="button" aria-pressed={fuelMode === 'perHa'} onClick={() => setFuelMode('perHa')}>
          Litres a hectare
        </button>
        <button type="button" aria-pressed={fuelMode === 'power'} onClick={() => setFuelMode('power')}>
          From tractor power
        </button>
      </div>
      {fuelMode === 'tractor' && (
        <TractorFuel
          pick={pick}
          setPick={setPick}
          opId={opId}
          opLabel={op.label}
          owners={owners.byOp[opId]}
          mine={owners.mine[opId]}
          signedIn={signedIn}
          onReported={loadOwners}
        />
      )}
      <div className={c.fields}>
        {fuelMode === 'tractor' ? null : fuelMode === 'perHa' ? (
          <label className={c.field}>
            <span>Fuel used</span>
            <span className={c.inputRow}>
              <NumInput value={fuelLHa} onChange={setFuelLHa} label="Litres a hectare" />
              <span className={c.unit}>L/ha</span>
            </span>
          </label>
        ) : (
          <>
            <label className={c.field}>
              <span>PTO power</span>
              <span className={c.inputRow}>
                <NumInput value={ptoHp} onChange={setPtoHp} label="Tractor PTO horsepower" digits={0} />
                <span className={c.unit}>hp</span>
              </span>
            </label>
            <label className={c.field}>
              <span>How hard it works</span>
              <span className={c.inputRow}>
                <select style={{ flex: 1, borderLeft: 0 }} value={load} onChange={(e) => setLoad(e.target.value as typeof load)}>
                  {LOADS.map((l) => (
                    <option key={l.id} value={l.id}>
                      {l.label}
                    </option>
                  ))}
                </select>
              </span>
            </label>
          </>
        )}
        <label className={c.field}>
          <span>Red diesel</span>
          <span className={c.inputRow}>
            <NumInput value={fuelPence} onChange={setFuelPence} label="Red diesel pence a litre" digits={1} />
            <span className={c.unit}>p/litre</span>
          </span>
        </label>
      </div>
      <p className={c.fine}>
        {fuelMode === 'tractor'
          ? ''
          : fuelMode === 'perHa'
            ? op.fuelLHa
              ? `${op.fuelLHa.source === 'sac' ? 'The SAC handbook (2024)' : 'Teagasc farm surveys'} put this job at ${op.fuelLHa.value} litres a hectare, measured on farm and contractor-size machines; a small tractor and implement can use far less.`
              : 'No published litres-a-hectare figure was found for this job: put in yours, or pick your tractor.'
            : 'ASABE’s sum: litres an hour = (0.22 × load + 0.096) × PTO kW. It is fitted to big tractors at full throttle and overstates small ones: the 0.096 alone puts a 50 hp PTO tractor at 3.6 L/h doing nothing. Pick your tractor instead where you can.'}{' '}
        Diesel is AHDB’s October 2026 price.
      </p>

      <h3 className={css.sub}>Tractor and driver</h3>
      <div className={css.seg} role="group" aria-label="Tractor">
        <button type="button" aria-pressed={tractorMode === 'own'} onClick={() => setTractorMode('own')}>
          Own tractor
        </button>
        <button type="button" aria-pressed={tractorMode === 'hire'} onClick={() => setTractorMode('hire')}>
          Hired with driver
        </button>
        <button type="button" aria-pressed={tractorMode === 'none'} onClick={() => setTractorMode('none')}>
          Self-propelled
        </button>
      </div>
      <div className={c.fields}>
        {tractorMode === 'own' && (
          <>
            <label className={c.field}>
              <span>Tractor cost</span>
              <span className={c.inputRow}>
                <span className={c.unit} style={{ padding: '0 0 0 12px' }}>
                  £
                </span>
                <NumInput value={tractor.price} onChange={(v) => setTractor({ ...tractor, price: v })} label="Tractor price" digits={0} placeholder="What you paid" />
              </span>
            </label>
            <label className={c.field}>
              <span>Engine power</span>
              <span className={c.inputRow}>
                <NumInput value={hp} onChange={setHp} label="Tractor engine horsepower" digits={0} />
                <span className={c.unit}>hp</span>
              </span>
            </label>
            <label className={c.field}>
              <span>Years kept</span>
              <span className={c.inputRow}>
                <NumInput value={tractor.years} onChange={(v) => setTractor({ ...tractor, years: v })} label="Tractor years kept" digits={0} />
              </span>
            </label>
            <label className={c.field}>
              <span>Hours a year</span>
              <span className={c.inputRow}>
                <NumInput value={tractor.hoursPerYear} onChange={(v) => setTractor({ ...tractor, hoursPerYear: v })} label="Tractor hours a year" digits={0} />
              </span>
            </label>
          </>
        )}
        {tractorMode !== 'hire' && (
          <>
            <label className={c.field}>
              <span>Driver</span>
              <span className={c.inputRow}>
                <NumInput value={labour} onChange={setLabour} label="Driver pounds an hour" />
                <span className={c.unit}>£/hour</span>
              </span>
            </label>
            <label className={c.field}>
              <span>Driver’s extra time</span>
              <span className={c.inputRow}>
                <NumInput value={labourExtra} onChange={setLabourExtra} label="Extra driver time percent" digits={0} />
                <span className={c.unit}>%</span>
              </span>
            </label>
          </>
        )}
      </div>
      <p className={c.fine}>
        {tractorMode === 'hire'
          ? `NAAC’s 2026 average for a 100 to 150 hp tractor with driver: ${money(TRACTOR_HIRE_PER_HOUR.value)} an hour, fuel on top.`
          : `The driver starts at the National Living Wage (${money(LABOUR_RATE.value)}); add employer’s costs if you pay them. Extra time is travel and the yard, as a share of the field hours.`}
        {tractorMode === 'own' && tractor.price > 0 && fixedTractorRv !== null
          ? ` After ${tractor.years} years at ${tractor.hoursPerYear} hours, ASABE’s curve puts it at ${Math.round(fixedTractorRv * 100)}% of the price.`
          : ''}
      </p>

      <h3 className={css.sub}>{machine ? machine.label : 'The implement'}</h3>
      <div className={c.fields}>
        <label className={c.field}>
          <span>Cost</span>
          <span className={c.inputRow}>
            <span className={c.unit} style={{ padding: '0 0 0 12px' }}>
              £
            </span>
            <NumInput value={implement.price} onChange={(v) => setImplement({ ...implement, price: v })} label="Implement price" digits={0} placeholder="What you paid" />
          </span>
        </label>
        <label className={c.field}>
          <span>Years kept</span>
          <span className={c.inputRow}>
            <NumInput value={implement.years} onChange={(v) => setImplement({ ...implement, years: v })} label="Implement years kept" digits={0} />
          </span>
        </label>
        <label className={c.field}>
          <span>Hours a year</span>
          <span className={c.inputRow}>
            <NumInput value={implement.hoursPerYear} onChange={(v) => setImplement({ ...implement, hoursPerYear: v })} label="Implement hours a year" digits={0} />
          </span>
        </label>
        {!machine && (
          <label className={c.field}>
            <span>Repairs a year</span>
            <span className={c.inputRow}>
              <NumInput value={implRepairPct} onChange={setImplRepairPct} label="Repairs percent of price a year" />
              <span className={c.unit}>% of cost</span>
            </span>
          </label>
        )}
        <label className={c.field}>
          <span>Interest</span>
          <span className={c.inputRow}>
            <NumInput value={interestPct} onChange={setInterestPct} label="Interest percent a year" />
            <span className={c.unit}>% a year</span>
          </span>
        </label>
        <label className={c.field}>
          <span>Insurance and shed</span>
          <span className={c.inputRow}>
            <NumInput value={insurancePct} onChange={setInsurancePct} label="Insurance percent of price a year" />
            <span className={c.unit}>% a year</span>
          </span>
        </label>
      </div>
      <p className={c.fine}>
        {machine
          ? `Repairs follow ASABE’s curve for a ${machine.label.toLowerCase()}, which rises as the hours build up.${implement.price > 0 && implRv !== null ? ` Resale after ${implement.years} years: about ${Math.round(implRv * 100)}% of the price.` : ''}`
          : 'ASABE has no figures for this machine, so put in repairs as a share of its price a year; resale is taken as nothing.'}{' '}
        Interest is on the money tied up in the machines, whether borrowed or your own.
      </p>

      {op.contractor?.value.per === 'bale' && (
        <div className={c.fields} style={{ marginTop: 12 }}>
          <label className={c.field}>
            <span>Bales a hectare</span>
            <span className={c.inputRow}>
              <NumInput value={bales} onChange={setBales} label="Bales a hectare" digits={0} />
            </span>
          </label>
        </div>
      )}

      {r ? (
        <div className={c.result}>
          <div className={c.resultLabel}>Your cost</div>
          <div className={c.resultMain}>
            {money(r.cost.perAcre.total)} an acre · {money(r.cost.perHa.total)} a hectare
          </div>
          <ul className={c.resultList}>
            <li>
              {money(r.cost.perHour.total)} an hour, doing {r.rate.toFixed(2)} ha ({(r.rate * ACRES_PER_HA).toFixed(1)} acres) an hour on {r.lph.toFixed(1)}{' '}
              litres.
            </li>
            <li>
              An acre: fuel {money(r.cost.perAcre.fuel)},{' '}
              {r.cost.perAcre.hire > 0 ? `tractor and driver hire ${money(r.cost.perAcre.hire)}` : `driver ${money(r.cost.perAcre.labour)}`}, repairs{' '}
              {money(r.cost.perAcre.repairs)}, owning the machines {money(r.cost.perAcre.machinery)}.
            </li>
            {bales > 0 && <li>That is {money(r.cost.perHa.total / bales)} a bale.</li>}
            {!r.ownTractor && tractorMode === 'own' && <li>Put in what the tractor cost to count owning it.</li>}
            {!r.ownImpl && <li>Put in what the {machine ? machine.label.toLowerCase() : 'implement'} cost to count owning it.</li>}
            {r.contractor && (
              <li>
                A contractor: <strong>{contractorLine(r.contractor, r.surcharge, bales)}</strong> (NAAC 2026 average
                {r.surcharge > 0 ? `, plus ${money(r.surcharge / ACRES_PER_HA)} an acre for diesel above NAAC’s ${NAAC_FUEL_BASIS * 100}p` : ''}).
              </li>
            )}
          </ul>
          <button type="button" className={css.use} onClick={() => onUse(opId, r.cost.perHa.fuel + r.cost.perHa.labour + r.cost.perHa.hire + r.cost.perHa.repairs, r.cost.perHa.machinery)}>
            Use this in the crop budget
          </button>
        </div>
      ) : (
        <p className={c.empty}>
          {fuelMode === 'tractor' && !tractorLph(pick, owners.byOp[opId])
            ? 'Pick your tractor, or put in the litres an hour it uses, and the answer appears here.'
            : 'Put in the work rate (or width and speed) and the answer appears here.'}
        </p>
      )}
    </section>
  );
}

function contractorLine(cn: { price: number; per: string }, surchargeHa: number, bales: number): string {
  switch (cn.per) {
    case 'ha':
      return `${money((cn.price + surchargeHa) / ACRES_PER_HA)} an acre (${money(cn.price + surchargeHa)} a hectare)`;
    case 'bale':
      return `${money(cn.price)} a bale${bales > 0 ? `, ${money((cn.price * bales + surchargeHa) / ACRES_PER_HA)} an acre` : ''}`;
    case 't':
      return `${money(cn.price)} a tonne`;
    default:
      return `${money(cn.price)} an hour`;
  }
}
