import Button from "antd/es/button";
import type { ReactNode } from "react";

function OnboardingStep({
  name,
  number,
  children,
}: {
  name: string;
  number: string;
  children: ReactNode;
}) {
  return (
    <li className="onboarding-item" data-onboarding-step={name}>
      <div className="onboarding-stage-heading">
        <span className="onboarding-node" aria-hidden="true">
          <span className="onboarding-node-text">{number}</span>
        </span>
        <div>
          <h3 data-stage-title=""></h3>
          <span className="onboarding-stage-status"></span>
        </div>
      </div>
      <p data-onboarding-text=""></p>
      <div className="onboarding-step-actions">{children}</div>
    </li>
  );
}

export default function OnboardingSteps() {
  return (
    <>
      <div className="dialog-head">
        <h2 id="onboardingTitle" tabIndex={-1}></h2>
      </div>
      <div className="dialog-body">
        <ol className="onboarding-steps" role="list">
          <OnboardingStep name="folder" number="01">
            <Button
              className="hw-button ui-button primary onboarding-folder-button"
              htmlType="button"
            ></Button>
            <p className="help" data-onboarding-support=""></p>
            <p className="warnings" data-onboarding-error="" role="alert"></p>
          </OnboardingStep>
          <OnboardingStep name="install" number="02">
            <label className="onboarding-install-dismiss">
              <input
                data-ui="input"
                type="checkbox"
                data-onboarding-dismiss-install=""
                className="hw-check"
              />
              <span></span>
            </label>
            <Button
              data-ui="button"
              htmlType="button"
              data-onboarding-install=""
              className="hw-button ui-button"
            ></Button>
            <p className="help" data-onboarding-manual="" role="status"></p>
          </OnboardingStep>
          <OnboardingStep name="clipboard" number="03">
            <Button
              data-ui="button"
              htmlType="button"
              data-onboarding-clipboard=""
              className="hw-button ui-button"
            ></Button>
            <p
              className="help"
              data-onboarding-clipboard-status=""
              role="status"
            ></p>
          </OnboardingStep>
        </ol>
      </div>
      <div className="dialog-foot" data-ui="toolbar">
        <p
          className="onboarding-folder-required"
          id="onboardingFolderRequired"
          role="status"
        ></p>
        <div className="onboarding-actions" data-ui="toolbar">
          <Button
            data-ui="button"
            htmlType="button"
            data-onboarding-next=""
            className="hw-button ui-button primary"
          ></Button>
        </div>
      </div>
    </>
  );
}
