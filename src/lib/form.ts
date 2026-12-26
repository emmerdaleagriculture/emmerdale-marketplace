/** Standard return shape for server actions used with useActionState. */
export type FormState = {
  ok?: boolean;
  error?: string;
  message?: string;
  /** Something was really stored. A bot trap answers `ok` without it. */
  saved?: boolean;
};

export const emptyFormState: FormState = {};
