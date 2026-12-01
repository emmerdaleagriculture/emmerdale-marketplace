'use client';

import { useActionState, useState } from 'react';
import { useKeptForm } from '@/lib/keptForm';
import {
  cancelJobAction,
  classifyAndDistributeAction,
  setServiceAction,
  markContactedAction,
  distributeNowAction,
  markCompletedAction,
} from './distribution-actions';
import type { FormState } from '@/lib/form';
import type { ServiceOption } from '@/components/forms/ServicePicker';
import f from '@/components/forms/forms.module.css';
import s from '../../admin.module.css';

const EMPTY: FormState = {};
/** The reason boxes empty once the action has gone through, and only then. */
const done = (st: FormState) => Boolean(st.ok);

function ActionResult({ state }: { state: FormState }) {
  if (state.error) return <p className={f.error}>{state.error}</p>;
  if (state.ok) return <p className={f.success}>{state.message}</p>;
  return null;
}

/**
 * Operator controls (§29): every action needs a reason where it mutates, and
 * everything lands in job_events with actor_type 'operator'.
 */
export function DistributionPanel({
  submissionId,
  status,
  serviceId,
  alsoServiceIds = [],
  services,
}: {
  submissionId: string;
  status: string;
  serviceId: number | null;
  /** Further services the customer also wants; shown to contractors, display only. */
  alsoServiceIds?: number[];
  services: ServiceOption[];
}) {
  const [classifyState, classify, classifying] = useActionState(classifyAndDistributeAction, EMPTY);
  const [distState, distribute, distributing] = useActionState(distributeNowAction, EMPTY);
  // Forms with something typed or picked submit through onSubmit (useKeptForm),
  // so a refusal doesn't wipe it: React resets a form after action={…}.
  const [cancelState, , cancelling, cancelForm] = useKeptForm(cancelJobAction, EMPTY, { resetWhen: done });
  const [completeState, , completing, completeForm] = useKeptForm(markCompletedAction, EMPTY, { resetWhen: done });
  const [pickedService, setPickedService] = useState('');
  const [serviceState, , settingService, serviceForm] = useKeptForm(setServiceAction, EMPTY);
  const [contactState, , markingContacted, contactForm] = useKeptForm(markContactedAction, EMPTY, { resetWhen: done });

  const cancellable = ['confirmed', 'distributed', 'quotes_receiving', 'accepted_awaiting_payment'].includes(status);
  const completable = ['awarded', 'contacted', 'scheduled', 'in_progress', 'completed_by_contractor'].includes(status);

  return (
    <div style={{ display: 'grid', gap: 16 }}>
      {status === 'confirmed' && serviceId === null && (
        <form action={classify} className={s.actions} style={{ alignItems: 'center', gap: 10 }}>
          <ActionResult state={classifyState} />
          <input type="hidden" name="submission_id" value={submissionId} />
          <select
            className={f.input}
            name="service_id"
            value={pickedService}
            onChange={(e) => setPickedService(e.target.value)}
            style={{ maxWidth: 280 }}
          >
            <option value="">Classify as…</option>
            {services.map((sv) => (
              <option key={sv.id} value={sv.id}>
                {sv.name}
              </option>
            ))}
          </select>
          <button className={s.btnApprove} type="submit" disabled={classifying || !pickedService}>
            {classifying ? 'Sending…' : 'Classify & distribute'}
          </button>
        </form>
      )}

      {/* The contractor called but never tapped "I've contacted the customer",
          so the 24h warning stands until someone records it. */}
      {status === 'awarded' && (
        <form {...contactForm} className={s.actions} style={{ alignItems: 'center', gap: 10 }}>
          <ActionResult state={contactState} />
          <input type="hidden" name="submission_id" value={submissionId} />
          <input
            className={f.input}
            name="reason"
            placeholder="How do you know? e.g. confirmed by phone"
            required
            maxLength={200}
            style={{ maxWidth: 320 }}
          />
          <button className={f.btnGhost} type="submit" disabled={markingContacted}>
            {markingContacted ? 'Saving…' : 'Mark contacted'}
          </button>
        </form>
      )}

      {/* Correcting the label at any later stage. The confirmed-and-unclassified
          case above is excluded: there, classifying is what sends the job. */}
      {!(status === 'confirmed' && serviceId === null) && (
        <form {...serviceForm} className={s.actions} style={{ alignItems: 'center', gap: 10 }}>
          <ActionResult state={serviceState} />
          <input type="hidden" name="submission_id" value={submissionId} />
          {/* Uncontrolled, keyed on the saved service, so a save remounts it
              on what the job now is. A refused save keeps the pick. */}
          <select
            key={serviceId ?? 'none'}
            className={f.input}
            name="service_id"
            defaultValue={serviceId ?? ''}
            style={{ maxWidth: 280 }}
            aria-label="Service"
          >
            <option value="">{serviceId === null ? 'Unclassified: set service…' : 'Service…'}</option>
            {services.map((sv) => (
              <option key={sv.id} value={sv.id}>
                {sv.name}
              </option>
            ))}
          </select>
          {/* Further work on the same job ("hedging/ditching and mowing"): the
              primary service stays the label and the pricing mode; these are
              shown to contractors as "Also wanted". Ctrl/Cmd-click for several;
              none selected clears them. Every service is offered, so a primary
              swap and "the old primary is now also wanted" is one save — the
              server drops whichever one is picked as primary. */}
          <select
            key={`also-${alsoServiceIds.join('-')}`}
            multiple
            className={f.input}
            name="also_service_ids"
            defaultValue={alsoServiceIds.map(String)}
            style={{ maxWidth: 280, minHeight: 96 }}
            aria-label="Also wanted"
            title="Also wanted (Ctrl/Cmd-click for several)"
          >
            {services.map((sv) => (
              <option key={sv.id} value={sv.id}>
                {sv.name}
              </option>
            ))}
          </select>
          <button
            className={f.btnGhost}
            type="submit"
            disabled={settingService}
          >
            {settingService ? 'Saving…' : 'Set service'}
          </button>
        </form>
      )}

      {status === 'confirmed' && serviceId !== null && (
        <form action={distribute} className={s.actions}>
          <ActionResult state={distState} />
          <input type="hidden" name="submission_id" value={submissionId} />
          <button className={s.btnApprove} type="submit" disabled={distributing}>
            {distributing ? 'Sending…' : 'Distribute now'}
          </button>
        </form>
      )}

      {completable && (
        <form {...completeForm} className={s.actions} style={{ alignItems: 'center', gap: 10 }}>
          <ActionResult state={completeState} />
          <input type="hidden" name="submission_id" value={submissionId} />
          <input
            className={f.input}
            name="reason"
            placeholder="Reason (goes in the audit log)"
            style={{ maxWidth: 320 }}
            required
          />
          <button className={s.btnApprove} type="submit" disabled={completing}>
            {completing ? 'Marking…' : 'Mark work complete'}
          </button>
        </form>
      )}

      {cancellable && (
        <form {...cancelForm} className={s.actions} style={{ alignItems: 'center', gap: 10 }}>
          <ActionResult state={cancelState} />
          <input type="hidden" name="submission_id" value={submissionId} />
          <input
            className={f.input}
            name="reason"
            placeholder="Reason (goes in the audit log)"
            style={{ maxWidth: 320 }}
            required
          />
          <button className={s.btnSuspend} type="submit" disabled={cancelling}>
            {cancelling ? 'Cancelling…' : 'Cancel job'}
          </button>
        </form>
      )}
    </div>
  );
}
