export class CloudImportError extends Error {
  constructor(public code: string, message = "Cloud import failed.") {
    super(message);
    this.name = "CloudImportError";
  }
}
