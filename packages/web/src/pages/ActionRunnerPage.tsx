import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useI18n } from '../i18n/I18nProvider.js';
import {
  useActionDetail,
  useApproveAction,
  useGuidance,
  useResolveException,
  useStartAction,
  useSubmitAction,
  useSubmitStep,
  useValidateGuidance,
} from '../api/hooks.js';
import { ApiError } from '../api/client.js';
import { enqueueSubmission } from '../offline/queue.js';
import { StatusBadge } from '../components/StatusBadge.js';
import { GuidancePanel } from '../components/GuidancePanel.js';
import { StepForm } from '../components/StepForm.js';
import { isSupervisorRole, useSession } from '../store/session.js';
import type { GuidanceResponse, SubmitStepResponse } from '../api/types.js';

/**
 * Exécution guidée d'une action terrain — cœur du produit.
 *
 * L'employé déroule les étapes définies par le responsable qualité ; l'assistant
 * les décompose sans jamais en ajouter. Chaque validation produit une preuve
 * horodatée et scellée par son empreinte.
 */
export function ActionRunnerPage(): JSX.Element {
  const { actionId = '' } = useParams();
  const { t, locale, formatDate } = useI18n();
  const role = useSession((state) => state.user?.role);
  const supervisor = isSupervisorRole(role);

  const detail = useActionDetail(actionId);
  const start = useStartAction(actionId);
  const submitStep = useSubmitStep(actionId);
  const submitAction = useSubmitAction(actionId);
  const approve = useApproveAction(actionId);
  const exception = useResolveException(actionId);
  const guidance = useGuidance(actionId);
  const validateGuidance = useValidateGuidance(actionId);

  const [openStepId, setOpenStepId] = useState<string | null>(null);
  const [guidanceByStep, setGuidanceByStep] = useState<Record<string, GuidanceResponse>>({});
  const [results, setResults] = useState<Record<string, SubmitStepResponse>>({});
  const [justificationLengths, setJustificationLengths] = useState<Record<string, number>>({});
  const [resolution, setResolution] = useState('');
  const [queuedOffline, setQueuedOffline] = useState(false);

  if (detail.isLoading) return <p className="text-sm text-slate-500">{t('common.loading')}</p>;
  if (detail.isError || !detail.data) {
    const message =
      detail.error instanceof ApiError ? detail.error.payload.message : t('common.error');
    return (
      <div className="card space-y-2">
        <p className="text-sm text-red-700">{message}</p>
        <Link to="/actions" className="btn-secondary">
          {t('common.back')}
        </Link>
      </div>
    );
  }

  const { action, definition, workflow, submissions, outstandingStepIds } = detail.data;
  const submissionByStep = new Map(submissions.map((item) => [item.stepId, item]));
  const readOnly = ['submitted', 'approved', 'rejected'].includes(action.status);
  const approvalStep = definition.steps.find((step) => step.stepType === 'approval');

  const handleStepSubmit = (
    stepId: string,
    input: { value?: string | null; justification?: string | null; fileId?: string | null },
  ) => {
    setQueuedOffline(false);
    submitStep.mutate(
      { stepId, ...input },
      {
        onSuccess: (result) => {
          setResults((previous) => ({ ...previous, [stepId]: result }));
          setJustificationLengths((previous) => {
            const next = { ...previous };
            delete next[stepId];
            return next;
          });
        },
        onError: (error) => {
          // Un garde-fou exigeant une justification renvoie la longueur minimale.
          if (error instanceof ApiError && error.payload.code === 'ERR_GUARDRAIL_VIOLATION') {
            const required = error.payload.details?.['requiredJustificationLength'];
            if (typeof required === 'number') {
              setJustificationLengths((previous) => ({ ...previous, [stepId]: required }));
            }
            return;
          }
          // Perte de réseau : la soumission est conservée pour rejeu (§7.1).
          if (!navigator.onLine) {
            void enqueueSubmission({
              actionId,
              stepId,
              payload: input,
              locale,
              queuedAt: new Date().toISOString(),
            });
            setQueuedOffline(true);
          }
        },
      },
    );
  };

  const loadGuidance = (stepId: string) => {
    guidance.mutate(stepId, {
      onSuccess: (result) => setGuidanceByStep((previous) => ({ ...previous, [stepId]: result })),
    });
  };

  const revalidateGuidance = (stepId: string) => {
    validateGuidance.mutate(stepId, { onSuccess: () => loadGuidance(stepId) });
  };

  const submitError = submitStep.error instanceof ApiError ? submitStep.error.payload : null;

  return (
    <div className="space-y-4">
      <header className="card space-y-2">
        <div className="flex flex-wrap items-start gap-2">
          <div className="mr-auto">
            <h1 className="text-lg font-semibold">{action.title}</h1>
            <p className="text-sm text-slate-500">{definition.objective}</p>
            <p className="mt-1 text-xs text-slate-500">
              {workflow.name} · {t('actions.clause')} {workflow.standardClause} ·{' '}
              {t('workflows.version')} {workflow.version}
            </p>
          </div>
          <StatusBadge status={action.status} />
        </div>

        <p className="text-sm text-slate-600">
          {t('actions.due')} : {formatDate(action.dueAt)}
        </p>

        {action.status === 'assigned' ? (
          <button
            type="button"
            className="btn-primary"
            onClick={() => start.mutate()}
            disabled={start.isPending}
          >
            {t('runner.start')}
          </button>
        ) : null}

        {action.blockedReason ? (
          <div className="rounded-lg bg-red-50 p-3 text-sm text-red-800">
            <p className="font-semibold">{t('runner.blocked')}</p>
            <p>{action.blockedReason}</p>
            <p className="mt-1 text-xs">{t('runner.blockedHelp')}</p>
          </div>
        ) : null}

        {queuedOffline ? (
          <p className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900">
            {t('offline.pending', { count: 1 })}
          </p>
        ) : null}
      </header>

      {action.status === 'blocked' && supervisor ? (
        <section className="card space-y-2">
          <h2 className="text-sm font-semibold">{t('runner.exception')}</h2>
          <textarea
            className="field min-h-[5rem]"
            value={resolution}
            onChange={(event) => setResolution(event.target.value)}
            placeholder={t('runner.exceptionResolution')}
          />
          <button
            type="button"
            className="btn-primary"
            disabled={exception.isPending || resolution.trim().length < 30}
            onClick={() => exception.mutate({ resolution })}
          >
            {t('runner.exception')}
          </button>
        </section>
      ) : null}

      <ol className="space-y-3">
        {definition.steps.map((step, index) => {
          const submission = submissionByStep.get(step.stepId);
          const result = results[step.stepId];
          const isOpen = openStepId === step.stepId;
          const done = submission !== undefined;

          return (
            <li key={step.stepId} className="card">
              <button
                type="button"
                className="flex w-full items-start gap-3 text-left"
                onClick={() => setOpenStepId(isOpen ? null : step.stepId)}
                aria-expanded={isOpen}
              >
                <span
                  className={`mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-semibold ${
                    done ? 'bg-emerald-100 text-emerald-700' : 'bg-slate-100 text-slate-600'
                  }`}
                >
                  {done ? '✓' : index + 1}
                </span>
                <span className="mr-auto">
                  <span className="block font-medium">{step.title}</span>
                  <span className="block text-xs text-slate-500">
                    {t('runner.step')} {step.sequence} {t('runner.of')} {definition.steps.length} ·{' '}
                    {step.required ? t('runner.required') : t('runner.optional')} · {step.stepType}
                  </span>
                </span>
              </button>

              {isOpen ? (
                <div className="mt-3 space-y-3 border-t border-slate-100 pt-3">
                  {step.instruction ? (
                    <p className="text-sm text-slate-700">{step.instruction}</p>
                  ) : null}

                  {step.aiGuidance.enabled ? (
                    <GuidancePanel
                      guidance={guidanceByStep[step.stepId]}
                      isLoading={guidance.isPending}
                      onLoad={() => loadGuidance(step.stepId)}
                      onValidate={() => revalidateGuidance(step.stepId)}
                      isValidating={validateGuidance.isPending}
                    />
                  ) : null}

                  {step.stepType === 'approval' ? (
                    <p className="rounded-lg bg-slate-50 px-3 py-2 text-sm text-slate-600">
                      {step.segregationOfDuties
                        ? t('runner.segregationNotice')
                        : t('runner.approvalPending')}
                    </p>
                  ) : (
                    <StepForm
                      step={step}
                      submission={submission}
                      disabled={readOnly || action.status === 'blocked'}
                      requiredJustificationLength={justificationLengths[step.stepId] ?? null}
                      onSubmit={(input) => handleStepSubmit(step.stepId, input)}
                      isSubmitting={submitStep.isPending}
                    />
                  )}

                  {submitError && submitStep.variables?.stepId === step.stepId ? (
                    <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800">
                      {submitError.message}
                      {Array.isArray(submitError.details?.['messages'])
                        ? ` — ${(submitError.details['messages'] as string[]).join(' ')}`
                        : ''}
                    </p>
                  ) : null}

                  {result ? (
                    <div className="space-y-1 rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-900">
                      <p className="font-medium">{t('runner.evidenceCaptured')}</p>
                      <p className="break-all font-mono text-[11px] text-emerald-800">
                        {t('runner.checksum')} : {result.evidence.checksum}
                      </p>
                      {result.guardrailMessages.map((message) => (
                        <p key={message} className="text-amber-800">
                          {message}
                        </p>
                      ))}
                      {result.createdNonConformityId ? (
                        <p className="font-medium text-red-800">{t('runner.ncCreated')}</p>
                      ) : null}
                    </div>
                  ) : null}
                </div>
              ) : null}
            </li>
          );
        })}
      </ol>

      <section className="card space-y-3">
        {outstandingStepIds.filter((stepId) => stepId !== approvalStep?.stepId).length === 0 ? (
          <p className="text-sm text-emerald-700">{t('runner.allStepsDone')}</p>
        ) : null}

        {!readOnly ? (
          <button
            type="button"
            className="btn-primary w-full"
            onClick={() => submitAction.mutate()}
            disabled={submitAction.isPending || action.status === 'blocked'}
          >
            {t('runner.submitAction')}
          </button>
        ) : null}

        {submitAction.error instanceof ApiError ? (
          <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800">
            {submitAction.error.payload.message}
          </p>
        ) : null}

        {action.status === 'submitted' ? (
          supervisor ? (
            <div className="flex gap-2">
              <button
                type="button"
                className="btn-primary flex-1"
                onClick={() => approve.mutate({ decision: 'approuve' })}
                disabled={approve.isPending}
              >
                {t('runner.approve')}
              </button>
              <button
                type="button"
                className="btn-secondary flex-1"
                onClick={() => approve.mutate({ decision: 'rejete' })}
                disabled={approve.isPending}
              >
                {t('runner.reject')}
              </button>
            </div>
          ) : (
            <p className="text-sm text-slate-600">{t('runner.approvalPending')}</p>
          )
        ) : null}

        {approve.error instanceof ApiError ? (
          <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800">
            {approve.error.payload.message}
          </p>
        ) : null}
      </section>
    </div>
  );
}
