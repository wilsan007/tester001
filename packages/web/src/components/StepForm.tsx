import { useState } from 'react';
import { useI18n } from '../i18n/I18nProvider.js';
import { useRegisterFile } from '../api/hooks.js';
import type { StepDefinitionView, SubmissionView } from '../api/types.js';

interface Props {
  step: StepDefinitionView;
  submission: SubmissionView | undefined;
  disabled: boolean;
  /** Longueur minimale de justification exigée par un garde-fou déclenché. */
  requiredJustificationLength: number | null;
  onSubmit: (input: { value?: string | null; justification?: string | null; fileId?: string | null }) => void;
  isSubmitting: boolean;
}

/**
 * Formulaire d'une étape, rendu selon son type (Annexe B).
 * Les libellés d'options viennent de l'API, déjà traduits.
 */
/**
 * Traduit une règle de validation en exemple lisible.
 *
 * Afficher l'expression régulière brute (« ^LOT-[0-9]{6}$ ») à un opérateur ne
 * l'aide pas : on lui montre un exemple de saisie valide.
 */
function formatHint(rule: string | undefined): string | undefined {
  if (!rule?.startsWith('regex:')) return undefined;
  const pattern = rule.slice('regex:'.length);
  const example = pattern
    .replace(/^\^/, '')
    .replace(/\$$/, '')
    .replace(/\[0-9\]\{(\d+)(,\d+)?\}/g, (_, count: string) => '0'.repeat(Number(count)))
    .replace(/\[A-Z0-9\]\{(\d+)(,\d+)?\}/g, (_, count: string) => 'A'.repeat(Number(count)))
    .replace(/\\d\{(\d+)\}/g, (_, count: string) => '0'.repeat(Number(count)));
  // Si le motif contient encore de la syntaxe, on s'abstient plutôt que
  // d'afficher quelque chose de trompeur.
  return /[\[\]{}()^$*+?\\|]/.test(example) ? undefined : example;
}

export function StepForm({
  step,
  submission,
  disabled,
  requiredJustificationLength,
  onSubmit,
  isSubmitting,
}: Props): JSX.Element {
  const { t } = useI18n();
  const registerFile = useRegisterFile();
  const [value, setValue] = useState(submission?.value ?? '');
  const [justification, setJustification] = useState(submission?.justification ?? '');
  const [fileId, setFileId] = useState<string | null>(submission?.fileId ?? null);

  const needsFile = ['photo', 'file_upload', 'signature'].includes(step.stepType);
  const needsValue = !needsFile && step.stepType !== 'instruction';

  const handleFile = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    registerFile.mutate(file, { onSuccess: (result) => setFileId(result.file.id) });
  };

  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    onSubmit({
      value: needsValue ? value : null,
      justification: justification.length > 0 ? justification : null,
      fileId,
    });
  };

  return (
    <form className="space-y-3" onSubmit={submit}>
      {step.stepType === 'text_input' ? (
        <textarea
          className="field min-h-[7rem]"
          value={value}
          onChange={(event) => setValue(event.target.value)}
          disabled={disabled}
          required={step.required}
        />
      ) : null}

      {step.stepType === 'number_input' || step.stepType === 'sensor_value' ? (
        <div className="flex items-center gap-2">
          <input
            className="field"
            type="number"
            step="any"
            inputMode="decimal"
            value={value}
            onChange={(event) => setValue(event.target.value)}
            disabled={disabled}
            required={step.required}
          />
          {step.unit ? <span className="text-sm font-medium text-slate-600">{step.unit}</span> : null}
        </div>
      ) : null}

      {step.stepType === 'choice' || step.stepType === 'approval' ? (
        <div className="grid gap-2 sm:grid-cols-2">
          {(step.choices ?? []).map((choice) => (
            <label
              key={choice}
              className={`flex cursor-pointer items-center gap-2 rounded-lg border px-3 py-2 text-sm ${
                value === choice ? 'border-brand-500 bg-brand-50' : 'border-slate-300 bg-white'
              }`}
            >
              <input
                type="radio"
                name={step.stepId}
                value={choice}
                checked={value === choice}
                onChange={(event) => setValue(event.target.value)}
                disabled={disabled}
              />
              {step.choiceLabels?.[choice] ?? choice}
            </label>
          ))}
        </div>
      ) : null}

      {step.stepType === 'checkbox' ? (
        <div className="space-y-2">
          {(step.choices ?? []).map((choice) => {
            const selected = value.split(',').filter(Boolean);
            const checked = selected.includes(choice);
            return (
              <label key={choice} className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={checked}
                  disabled={disabled}
                  onChange={() =>
                    setValue(
                      (checked ? selected.filter((item) => item !== choice) : [...selected, choice]).join(
                        ',',
                      ),
                    )
                  }
                />
                {step.choiceLabels?.[choice] ?? choice}
              </label>
            );
          })}
        </div>
      ) : null}

      {step.stepType === 'date' ? (
        <input
          className="field"
          type="date"
          value={value}
          onChange={(event) => setValue(event.target.value)}
          disabled={disabled}
          required={step.required}
        />
      ) : null}

      {step.stepType === 'confirmation' ? (
        <div className="flex gap-2">
          {['true', 'false'].map((option) => (
            <button
              key={option}
              type="button"
              disabled={disabled}
              onClick={() => setValue(option)}
              className={value === option ? 'btn-primary' : 'btn-secondary'}
            >
              {option === 'true' ? t('common.yes') : t('common.no')}
            </button>
          ))}
        </div>
      ) : null}

      {['barcode_scan', 'qr_scan', 'location_check', 'knowledge_question'].includes(step.stepType) ? (
        <input
          className="field"
          type="text"
          value={value}
          onChange={(event) => setValue(event.target.value)}
          disabled={disabled}
          required={step.required}
          placeholder={formatHint(step.validationRule)}
        />
      ) : null}

      {needsFile ? (
        <div className="space-y-1">
          <label className="btn-secondary cursor-pointer">
            {t('runner.attachFile')}
            <input
              type="file"
              className="hidden"
              onChange={handleFile}
              disabled={disabled || registerFile.isPending}
              accept={step.stepType === 'photo' ? 'image/*' : undefined}
              capture={step.stepType === 'photo' ? 'environment' : undefined}
            />
          </label>
          {fileId ? <p className="text-xs text-emerald-700">{t('runner.fileAttached')}</p> : null}
        </div>
      ) : null}

      {requiredJustificationLength !== null ? (
        <label className="block space-y-1">
          <span className="text-sm font-medium">
            {t('runner.justificationRequired', { count: requiredJustificationLength })}
          </span>
          <textarea
            className="field min-h-[5rem]"
            value={justification}
            onChange={(event) => setJustification(event.target.value)}
            disabled={disabled}
          />
        </label>
      ) : null}

      <button type="submit" className="btn-primary" disabled={disabled || isSubmitting}>
        {isSubmitting ? t('common.loading') : t('runner.submitStep')}
      </button>
    </form>
  );
}
