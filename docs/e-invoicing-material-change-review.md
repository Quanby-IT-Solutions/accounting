# Material change review procedure

This draft procedure supports item 6 of the technical evaluation checklist.
The applicant records the responsible reviewers and adopts the procedure before
using it as operational evidence.

1. **Review impact before deployment.** Open a change record for the proposed
   version, immutable build or commit reference, and deployment scope. Review
   architecture, core functions, data model, interfaces, hosting, encryption,
   authentication, data location, security, integrity, interoperability,
   reliability, and BIR access. Classify the change as material when it affects
   any of those areas. Record the rationale for a minor classification as well.
2. **Review the verification evidence.** Record affected environments and
   clients, expected changes, migration and rollback steps, and observed test
   results. For material changes, the responsible reviewers document the
   decision and approval time in the change record, with a reference to testing
   and recovery evidence. The applicant checks whether the change requires
   BIR action and records the determination and any applicable approval
   separately before deployment.
3. **Deploy the approved build.** Confirm the build and target match the approval.
   Record actual deployment time and confirm the post-deployment verification
   result. Follow the reviewed rollback procedure if verification fails.
4. **Record the deployment.** In **Setup → Release Log**, a platform administrator
   records the version, build, classification, approver, deployment time, and
   change summary. A material entry also requires the affected areas, approval
   reference, approval time, and a verification evidence reference. Approval
   cannot be later than deployment. Use references to records in protected
   storage and keep credentials and taxpayer data out of the log.
5. **Review the evidence for the evaluated build.** Match the Release Log entry
   to the approved change, tested build, actual deployment, and any BIR
   correspondence. Historical entries retain their original facts. Review the
   original source documents when structured review details are unavailable.
