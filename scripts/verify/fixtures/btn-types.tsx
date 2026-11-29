import Btn from "../../../src/components/Btn";

// These are compile-time public API checks, never a production entrypoint.
export const valid = (
  <>
    <Btn variant="bold" bold icon="+" autoLoading onAction={async () => {}} />
    <Btn href="/target" target="_blank" />
    <Btn htmlType="submit" />
    <Btn.Icon icon="+" aria-label="Add" />
    <Btn.Upload
      file={{ onFiles: async () => {} }}
      confirm={{ title: "Import?" }}
    />
    <Btn.Menu menu={{ menu: { items: [] } }} />
  </>
);

// @ts-expect-error Links cannot also execute a command.
export const linkAction = <Btn href="/target" onAction={() => {}} />;
export const fileMenu = (
  // @ts-expect-error File selection and dropdown menus are exclusive triggers.
  <Btn file={{ onFiles: () => {} }} menu={{ menu: { items: [] } }} />
);
// @ts-expect-error Native form submission cannot be replaced with a command.
export const submitAction = <Btn htmlType="submit" onAction={() => {}} />;
export const confirmLink = (
  // @ts-expect-error Confirmation wraps an action, not a native navigation.
  <Btn href="/target" confirm={{ title: "Continue?" }} />
);
// @ts-expect-error Icon shorthand requires an accessible name.
export const unnamedIcon = <Btn.Icon icon="+" />;
// @ts-expect-error Upload shorthand requires the file configuration.
export const missingUpload = <Btn.Upload>Import</Btn.Upload>;
