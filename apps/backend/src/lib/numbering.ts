import type { FastifyInstance } from "fastify";

export async function ensureNumberingSettings(app: FastifyInstance, companyId: string) {
  await app.db.query(
    `
      insert into numbering_settings (company_id, doc_type, prefix, separator, include_fy, fy_format, padding)
      select $1::uuid, defaults.doc_type, defaults.prefix, '-', false, 'YY-YY', 4
      from (
        values
          ('invoice', 'INV'),
          ('bill', 'BILL'),
          ('receipt', 'REC'),
          ('payment', 'PAY'),
          ('credit_note', 'CN')
      ) as defaults(doc_type, prefix)
      on conflict (company_id, doc_type) do nothing
    `,
    [companyId],
  );
}
