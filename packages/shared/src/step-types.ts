import { z } from 'zod';
import type { LocalizedText } from './i18n.js';

/**
 * Types d'étapes supportés — Annexe B de la spécification.
 * Supported step types — Appendix B of the specification.
 */
export const stepTypeSchema = z.enum([
  'instruction',
  'text_input',
  'number_input',
  'choice',
  'checkbox',
  'date',
  'signature',
  'photo',
  'file_upload',
  'barcode_scan',
  'qr_scan',
  'sensor_value',
  'location_check',
  'confirmation',
  'knowledge_question',
  'approval',
]);

export const STEP_TYPES = stepTypeSchema.options;
export type StepType = z.infer<typeof stepTypeSchema>;

export const evidenceTypeSchema = z.enum([
  'manual',
  'photo',
  'file',
  'sensor',
  'system',
  'signature',
]);
export const EVIDENCE_TYPES = evidenceTypeSchema.options;
export type EvidenceType = z.infer<typeof evidenceTypeSchema>;

export interface StepTypeDescriptor {
  /** Usage métier (colonne « Usage » de l'Annexe B). */
  usage: LocalizedText;
  /** Preuve générée par le type d'étape. */
  evidenceProduced: LocalizedText;
  /** Nature de la preuve persistée dans `evidence.evidence_type`. */
  evidenceType: EvidenceType;
  /** Exemple d'énoncé terrain. */
  example: LocalizedText;
  /** Une valeur scalaire est-elle attendue dans `evidence.value` ? */
  expectsValue: boolean;
  /** Un fichier est-il attendu dans `evidence.file_id` ? */
  expectsFile: boolean;
}

export const STEP_TYPE_CATALOG: Record<StepType, StepTypeDescriptor> = {
  instruction: {
    usage: { fr: 'Information pure', en: 'Information only' },
    evidenceProduced: { fr: 'Lecture confirmée', en: 'Read receipt' },
    evidenceType: 'system',
    example: { fr: 'Lisez la procédure P-001', en: 'Read procedure P-001' },
    expectsValue: false,
    expectsFile: false,
  },
  text_input: {
    usage: { fr: 'Saisie libre', en: 'Free text entry' },
    evidenceProduced: { fr: 'Texte saisi', en: 'Captured text' },
    evidenceType: 'manual',
    example: { fr: "Décrivez l'anomalie", en: 'Describe the anomaly' },
    expectsValue: true,
    expectsFile: false,
  },
  number_input: {
    usage: { fr: 'Mesure', en: 'Measurement' },
    evidenceProduced: { fr: 'Valeur + unité', en: 'Value + unit' },
    evidenceType: 'manual',
    example: { fr: 'Température : ___ °C', en: 'Temperature: ___ °C' },
    expectsValue: true,
    expectsFile: false,
  },
  choice: {
    usage: { fr: 'Choix unique', en: 'Single choice' },
    evidenceProduced: { fr: 'Option sélectionnée', en: 'Selected option' },
    evidenceType: 'manual',
    example: { fr: 'Pertinent / Non pertinent', en: 'Relevant / Not relevant' },
    expectsValue: true,
    expectsFile: false,
  },
  checkbox: {
    usage: { fr: 'Choix multiples', en: 'Multiple choice' },
    evidenceProduced: { fr: 'Liste cochée', en: 'Checked list' },
    evidenceType: 'manual',
    example: { fr: 'Cochez les facteurs identifiés', en: 'Tick the identified factors' },
    expectsValue: true,
    expectsFile: false,
  },
  date: {
    usage: { fr: 'Date', en: 'Date' },
    evidenceProduced: { fr: 'Horodatage', en: 'Timestamp' },
    evidenceType: 'manual',
    example: { fr: "Date de l'audit", en: 'Audit date' },
    expectsValue: true,
    expectsFile: false,
  },
  signature: {
    usage: { fr: 'Validation manuscrite', en: 'Handwritten validation' },
    evidenceProduced: { fr: 'Fichier image', en: 'Image file' },
    evidenceType: 'signature',
    example: { fr: 'Signez pour approbation', en: 'Sign to approve' },
    expectsValue: false,
    expectsFile: true,
  },
  photo: {
    usage: { fr: 'Photo terrain', en: 'Field photo' },
    evidenceProduced: {
      fr: 'Fichier image + métadonnées EXIF',
      en: 'Image file + EXIF metadata',
    },
    evidenceType: 'photo',
    example: { fr: 'Photo du défaut', en: 'Photo of the defect' },
    expectsValue: false,
    expectsFile: true,
  },
  file_upload: {
    usage: { fr: 'Document', en: 'Document' },
    evidenceProduced: { fr: 'Fichier + checksum', en: 'File + checksum' },
    evidenceType: 'file',
    example: { fr: "Joindre l'analyse", en: 'Attach the analysis' },
    expectsValue: false,
    expectsFile: true,
  },
  barcode_scan: {
    usage: { fr: 'Identification', en: 'Identification' },
    evidenceProduced: { fr: 'Code scanné + horodatage', en: 'Scanned code + timestamp' },
    evidenceType: 'manual',
    example: { fr: "Scannez l'équipement", en: 'Scan the equipment' },
    expectsValue: true,
    expectsFile: false,
  },
  qr_scan: {
    usage: { fr: 'Identification', en: 'Identification' },
    evidenceProduced: { fr: 'Code scanné + horodatage', en: 'Scanned code + timestamp' },
    evidenceType: 'manual',
    example: { fr: 'Scannez le QR code du document', en: 'Scan the document QR code' },
    expectsValue: true,
    expectsFile: false,
  },
  sensor_value: {
    usage: { fr: 'IoT', en: 'IoT' },
    evidenceProduced: {
      fr: 'Valeur automatique + device_id',
      en: 'Automatic value + device_id',
    },
    evidenceType: 'sensor',
    example: { fr: 'Température automatique', en: 'Automatic temperature' },
    expectsValue: true,
    expectsFile: false,
  },
  location_check: {
    usage: { fr: 'Géolocalisation', en: 'Geolocation' },
    evidenceProduced: { fr: 'GPS + rayon', en: 'GPS + radius' },
    evidenceType: 'manual',
    example: { fr: 'Confirmez le site', en: 'Confirm the site' },
    expectsValue: true,
    expectsFile: false,
  },
  confirmation: {
    usage: { fr: 'Oui/Non structuré', en: 'Structured yes/no' },
    evidenceProduced: { fr: 'Booléen', en: 'Boolean' },
    evidenceType: 'manual',
    example: { fr: 'Confirmez-vous la conformité ?', en: 'Do you confirm conformity?' },
    expectsValue: true,
    expectsFile: false,
  },
  knowledge_question: {
    usage: { fr: 'QCM', en: 'Quiz' },
    evidenceProduced: { fr: 'Réponse + score', en: 'Answer + score' },
    evidenceType: 'manual',
    example: { fr: 'Quiz sécurité', en: 'Safety quiz' },
    expectsValue: true,
    expectsFile: false,
  },
  approval: {
    usage: { fr: 'Décision de validation', en: 'Approval decision' },
    evidenceProduced: {
      fr: 'Décision + commentaire + horodatage',
      en: 'Decision + comment + timestamp',
    },
    evidenceType: 'system',
    example: { fr: "Validez l'analyse", en: 'Approve the analysis' },
    expectsValue: true,
    expectsFile: false,
  },
};
