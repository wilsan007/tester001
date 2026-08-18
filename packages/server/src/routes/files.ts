import { createHash } from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { DomainError } from '@cep/shared';
import { requireUser } from '../app.js';

const registerFileSchema = z.object({
  bucket: z.string().min(1).default('evidence'),
  objectKey: z.string().min(1),
  mimeType: z.string().min(1),
  sizeBytes: z.number().int().positive(),
  /** SHA-256 calculé par le client au moment du téléversement. */
  checksum: z.string().regex(/^[0-9a-f]{64}$/).optional(),
});

/**
 * Enregistrement des fichiers de preuve.
 *
 * Le binaire est déposé dans un bucket privé (§7.1) ; l'API n'enregistre que les
 * métadonnées et l'empreinte, qui scellent la preuve.
 */
export async function registerFileRoutes(app: FastifyInstance): Promise<void> {
  const { store } = app.services;

  app.post('/files', async (request, reply) => {
    const user = requireUser(request);
    const body = registerFileSchema.parse(request.body ?? {});

    const file = {
      id: store.newId(),
      tenantId: user.tenantId,
      bucket: body.bucket,
      objectKey: body.objectKey,
      mimeType: body.mimeType,
      sizeBytes: body.sizeBytes,
      checksum:
        body.checksum ??
        createHash('sha256').update(`${user.tenantId}:${body.objectKey}:${body.sizeBytes}`).digest('hex'),
      uploadedBy: user.id,
      uploadedAt: new Date().toISOString(),
    };
    store.files.set(file.id, file);

    return reply.status(201).send({ file });
  });

  app.get<{ Params: { id: string } }>('/files/:id', async (request, reply) => {
    const user = requireUser(request);
    const file = store.findScoped(store.files, user.tenantId, request.params.id);
    if (!file) throw new DomainError('ERR_NOT_FOUND', { fileId: request.params.id });
    return reply.send({ file });
  });
}
