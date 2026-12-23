/**
 * Who runs this app: the single source for the Impressum and the privacy policy. An empty text is
 * shown as a visible gap on both pages, together with a draft notice; null leaves the line out.
 */
export type Operator = {
  /** First and last name, or the registered company name with its legal form. */
  name: string;
  /** Street and number. A post box is not enough. */
  street: string;
  /** Postcode and town. */
  city: string;
  country: string;
  email: string;
  phone: string | null;
  /** USt-IdNr. or Wirtschafts-IdNr., only when there is one. Never the ordinary Steuernummer. */
  vatId: string | null;
  /** For example "Amtsgericht Musterstadt, HRB 12345", only for registered companies. */
  register: string | null;
};

export const OPERATOR: Operator = {
  name: "",
  street: "",
  city: "",
  country: "Deutschland",
  email: "",
  phone: "",
  vatId: null,
  register: null,
};

export const isComplete = (operator: Operator) =>
  Object.values(operator).every((value) => value === null || value.trim() !== "");
