# TOR – FMIS: Technical Specifications

> **Government Service Insurance System**
> _Paseguruhan ng mga Naglilingkod sa Pamahalaan_

---

## A. TECHNICAL SPECIFICATIONS

_Instruction to Bidders:_ Bidders must state in the column "Statement of Compliance" either "Comply" or "Not Comply" against each of the individual parameters of each Specification stating the corresponding performance parameter of the equipment offered. Statements of "Comply" or "Not Comply" must be supported by evidence in a Bidders Bid and cross-referenced to that evidence. Evidence shall be in the form of manufacturer's un-amended sales literature, unconditional statements of specification and compliance issued by the manufacturer, samples, independent test data etc., as appropriate. A statement that is not supported by evidence or is subsequently found to be contradicted by the evidence presented will render the Bid under evaluation liable for rejection. A statement either in the Bidders statement of compliance or the supporting evidence that is found to be false either during Bid evaluation, post-qualification or the execution of the Contract may be regarded as fraudulent and render the Bidder or supplier liable for prosecution subject to the provisions of ITB Clause 3.1(a)(ii) and/or GCC Clause 2.1(a)(ii).

---

## G.1 FUNCTIONAL REQUIREMENTS

The following are the defined and specific functionalities or features that an application or product must have as required by the different business units concerned:

### 1. FMIS Core System Modules

#### a. General Ledger (GL) Module

The GL module will enable the users to have a comprehensive management of the organization's chart of accounts, journal entries, and period-end activities. This module ensures compliance with regulatory standards, and supports currency management, document management, and real-time data integration from feeder systems. It streamlines the organization's financial processes and enhances decision-making through advanced analysis, trend identification, and customizable reporting features.

#### b. Accounts Payable (AP) Module

The AP module streamlines the management of the organization's payables by allowing the users to create, edit, and delete purchase orders and other AP records, match invoices to received goods/services, and manage payment approvals and scheduling. It supports both electronic and manual disbursement voucher, payment processes, management of discrepancy, and digital capture of receipt and invoice details.

#### c. Accounts Receivable (AR) Module

The AR module allows the users to monitor and manage the credit extended to the organization's members, including setting credit limits and creating credit policies. It facilitates the digital creation and distribution of invoices, supports various payment methods, and ensures real-time account updates.

#### d. Finance Module

The Finance module is designed to enhance the financial management of the organization by offering real-time monitoring of its cash positions, bank account management, and integration with electronic bank statements.

#### e. Asset Management Module

The Asset Management module provides a complete solution for managing an organization's assets, from recording new acquisitions and classifying them into predefined categories to calculating depreciation and amortization.

#### f. Budgeting and Forecasting Module

The Budgeting and Forecasting module allow the users to meticulously plan and manage the organization's financial budgets, including their creation, submission, monitoring, and revision across various organizational levels.

#### g. Tax Management Module

The Tax Management module enables the users to accurately calculate and manage the tax obligations of the organization, supporting various tax types and taxable income computations. It composes of several tax management tools including error validation and correction, and the ability to create and integrate tax schedule templates with account payable, receivable, and payroll data.

#### h. Reconciliation Module

The Reconciliation module is designed to streamline the financial reconciliation process of the organization by automatically importing, mapping, and updating financial data from various internal and external sources. It covers tools for automatic identification and resolution of reconciliation items, validation of financial data, and flagging of missing information for immediate resolution.

#### i. Business Intelligence and Analytics Module

The Business Intelligence and Analytics offers real-time monitoring, analysis, and reporting on the organization's financial performance, featuring customizable dashboards, predictive analytics, financial health evaluations, and collaboration tools to support the management's decision making.

#### j. Financial Reporting and Other Reports Generation Module

This module serves as the backbone for financial transparency and accountability, enabling the generation of essential financial documents such as balance sheets, income statements, and cash flow statements. The module supports various reporting standards and can be tailored to meet specific organizational or regulatory requirements.

#### k. Workflow/Task Management Module

The Workflow/Task Management module is designed to streamline and automate the flow of financial tasks and processes within the organization. It provides tools for designing workflow templates, assigning tasks, setting deadlines, and tracking progress. This module improves collaboration and efficiency by ensuring that all financial tasks are completed in a timely and orderly manner, with clear accountability and visibility into each step of the process.

#### l. User Access and Management Module

The User Access and Management module controls who can access the financial system and what they can do within it. It involves setting up user profiles, defining roles with specific permissions, and managing authentication methods. The goal is to protect sensitive financial data while providing users with the access they need to perform their jobs effectively. It often includes features for monitoring user activity and managing password policies.

#### m. System Configurability Module

The System Configurability Module allows organizations to tailor the financial system to their unique needs without extensive custom coding. This module includes settings and options for modifying system behavior, user interfaces, report formats, and more. It provides the flexibility to adapt to changing business environments, regulatory updates, and evolving organizational structures.

#### n. Integration Capabilities Module

This module must ensure that the financial system can communicate and exchange data with other systems used by the organization, such as ERP, SAP, HR systems, etc. This module must include APIs, middleware, and other tools that facilitate the seamless flow of financial information across different platforms, eliminating data silos and improving overall operational efficiency.

#### o. Security and Audit Trail Module

The Security and Audit Trail module is critical for safeguarding financial data and ensuring compliance with various regulations. It includes features for encryption, intrusion detection, and access control. Additionally, it maintains a detailed log of all system activities, providing an audit trail that can be used for forensic analysis, compliance reporting, and detecting unauthorized access or fraudulent activities. The logs must be accessible to GSIS personnel with capability to integrate or export to security monitoring tools.

#### p. Accounts Maintenance Module

The Accounts Maintenance module is responsible for the ongoing management of chart of accounts, general ledger entries, reconciliations, etc. (e.g. new GL, new Cost Center) It ensures that all financial transactions are accurately recorded, categorized, and reflected in the financial statements. This module is essential for maintaining the integrity of financial data and supporting effective financial analysis and reporting.

#### q. Project Procurement Management Module

This module oversees the procurement aspect of project management, encompassing vendor selection, purchase requisitions, purchase orders, and contract management. It ensures that procurement activities are conducted in accordance with organizational policies and objectives, focusing on cost control, quality assurance, and timely delivery of goods and services.

#### r. Billing and Collections Module

The Billing and Collections Module will cover the invoicing and payment collection processes. It supports the creation of accurate and timely bills, manages accounts receivable, and tracks customer payments. The module often includes features for handling different payment methods, setting up payment reminders, and managing overdue accounts to optimize cash flow. The payment module should be able to support other payments intended for other funds, using payment reference numbers.

### 2. Multiple Funds Management

The proposed solution must support multiple funds management, enabling GSIS to administer and configure fund structures within a single, centralized platform.

### 3. Logging and Monitoring

The proposed solution must have Logging and Monitoring for transactions, errors, and system interactions in a unified view. Monitoring tools must track the health of module integrations, detect potential issues.

> For detailed functional requirements, please see _Attachment B - Detailed Functional Specification Requirements_.

---

## G.2 NON-FUNCTIONAL REQUIREMENTS

Non-Functional Requirements (NFRs) define the operational conditions and constraints under which the system must operate and are essential for ensuring the usability, reliability, and efficiency of the final product.

### G.2.1 Environment Requirements

| Item    | Specification                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| ------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| G.2.1.1 | The proposed solution must provide the following environments for SaaS and if required for PaaS as well: (1) Development, (2) Test/Staging, (3) Production and (4) Disaster Recovery.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| G.2.1.2 | The environments to be provided must be in Japan and Asia Pacific countries. GSIS must be able to choose the Primary and Secondary region for the proposed solution. The proposed solution must be compliant with data privacy and existing sovereignty requirements in the Philippines.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| G.2.1.3 | The cloud service provider shall ensure that all data, including backups and disaster recovery instances, is hosted in a jurisdiction that complies with internationally recognized standards for data security and privacy, such as the National Institute of Standards and Technology (NIST) Special Publication 800-53 (Security and Privacy Controls for Information Systems and Organizations) or equivalent. The hosting location must align with the principles of data sovereignty, ensuring that data remains subject to legal and regulatory frameworks compatible with Philippine laws, specifically Republic Act No. 10173 (Data Privacy Act of 2012). The Service provider shall certify that the physical location of all cloud instances supports uninterrupted compliance with these requirements and avoids jurisdictions that may introduce risks to data accessibility, security, or legal oversight as determined by the procuring entity. |

### G.2.2 Backup and Recovery

| Item     | Specification                                                                                                                                                                                                                                                                                                                      |
| -------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| G.2.2.1  | The proposed solution must have an automated backup that is fully managed by the vendor.                                                                                                                                                                                                                                           |
| G.2.2.2  | The vendor must implement regular automated backups for production and non-production environments.                                                                                                                                                                                                                                |
| G.2.2.3  | The proposed solution must include the following backup for database and operating system for both production and non-production environments: **Daily Incremental Backup**, **Weekly Full Backup**.                                                                                                                               |
| G.2.2.4  | All backups must be retained for at least ninety (90) calendar days. The ninety (90) calendar days of data retention should be in the production environment and must be copied in real time to the disaster recovery site environment. The production and disaster recovery environments should be in different regions/location. |
| G.2.2.5  | All backups must be encrypted with AES256, stored onsite and offsite, and available for download by GSIS.                                                                                                                                                                                                                          |
| G.2.2.6  | The proposed solution must have role-based access control to ensure that only authorized GSIS personnel have access to the backup data.                                                                                                                                                                                            |
| G.2.2.7  | The proposed solution must be capable of implementing and running online backup jobs without causing production disruption or performance degradation.                                                                                                                                                                             |
| G.2.2.8  | The proposed solution must be capable of point-in-time recovery to restore or recover data from a particular set of data in the past.                                                                                                                                                                                              |
| G.2.2.9  | The vendor provide a weekly backup status report to GSIS.                                                                                                                                                                                                                                                                          |
| G.2.2.10 | The vendor shall conduct an annual backup restoration test in coordination with GSIS.                                                                                                                                                                                                                                              |

### G.2.3 Batch Jobs

| Item     | Specification                                                                                                                                                                                       |
| -------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| G.2.3.1  | The proposed solution must provide functionality to create and define batch jobs to automate repetitive tasks and processes.                                                                        |
| G.2.3.2  | Users must be able to specify the parameters, settings, and dependencies for each batch job during the creation process.                                                                            |
| G.2.3.3  | The proposed solution must support the configuration of runtime schedules for batch jobs, including frequencies such as daily, weekly, monthly, or custom intervals.                                |
| G.2.3.4  | The proposed solution must offer comprehensive monitoring capabilities to track the status, progress, and execution history of batch jobs.                                                          |
| G.2.3.5  | Users must be able to view real-time updates on batch job execution, including start times, end times, success rates, and any errors encountered or exceptions.                                     |
| G.2.3.6  | The proposed solution must allow authorized users to manually trigger or re-trigger batch jobs through a user-friendly interface.                                                                   |
| G.2.3.7  | Users must be able to initiate batch job executions on demand, subject to required approvals, regardless of the predefined schedule, to accommodate ad-hoc requirements or urgent processing needs. |
| G.2.3.8  | Batch jobs must support the specification of input parameters, configuration options, and dependencies to ensure proper execution and data integrity.                                               |
| G.2.3.9  | The proposed solution must maintain detailed logs and audit trails for all batch job activities, including job creation, scheduling, execution, and completion.                                     |
| G.2.3.10 | The proposed solution must support configurable alerting and notification mechanisms to inform users of batch job status changes, errors, or exceptions.                                            |
| G.2.3.11 | Users must receive timely notifications via email, SMS, or in-app alerts to stay informed about critical batch job events and potential issues.                                                     |
| G.2.3.12 | The proposed solution must implement robust error handling mechanisms to detect, report, and recover from batch job failures or exceptions.                                                         |
| G.2.3.13 | Users must have options to retry failed batch jobs, rollback transactions, apply compensating actions, or escalate issues to designated support teams for resolution.                               |
| G.2.3.14 | The proposed solution must include features to optimize batch job performance and resource utilization, such as parallel processing, load balancing, and task prioritization.                       |
| G.2.3.15 | The proposed solution must provide appropriate automated data error handling for batch jobs/processes.                                                                                              |
| G.2.3.16 | The batch jobs must have proper controls to avoid double posting or possible issue when running with other jobs.                                                                                    |

### G.2.4 Client Requirements

| Item    | Specification                                                                                                                          |
| ------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| G.2.4.1 | The proposed solution must be a web-based application, mobile responsive, and must also be usable in tablet and smartphone devices.    |
| G.2.4.2 | The proposed solution must be accessible and functional on mobile (such as tablet, smartphones) and computer (desktop/laptop) devices. |
| G.2.4.3 | The proposed solution must support the existing Client Operating Systems and Web browser versions of GSIS. See Attachment D.           |
| G.2.4.4 | The proposed solution must be able to support latest version of Client Operating Systems and Web browser available.                    |

### G.2.5 Disaster Recovery and Business Continuity

| Item    | Specification                                                                                                                                                                                                                                                                                                                |
| ------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| G.2.5.1 | The proposed solution must be hosted in at least two regions: Primary and Secondary, with the Primary region hosting the Production environment, paired to a Secondary region hosting the Disaster Recovery environment. GSIS must be able to choose the Primary region for the proposed solution.                           |
| G.2.5.2 | The vendor must provide a comprehensive business continuity plan, including disaster recovery with automated failover from the primary and secondary regions, and conduct annual disaster recovery tests to verify system resilience.                                                                                        |
| G.2.5.3 | The Disaster Recovery environment must be identical to the Production environment. All critical functionalities and capabilities of the application must be available in the DR environment.                                                                                                                                 |
| G.2.5.4 | The vendor shall manage all replication capabilities from production to DR environment, as well as assuring data replication and consistency.                                                                                                                                                                                |
| G.2.5.5 | The proposed solution must be able to synchronize Production and DR environments real time.                                                                                                                                                                                                                                  |
| G.2.5.6 | In the event of a disaster, the production environment must be able to switchover to DR within **RTO=12hrs** and **RPO=1hr**.                                                                                                                                                                                                |
| G.2.5.7 | During an outage, the vendor must notify GSIS about any ongoing issues, expected resolution times, and steps being taken to recover service.                                                                                                                                                                                 |
| G.2.5.8 | The vendor must complete the following Disaster Recovery Exercises: **Quarterly Tabletop Exercises**, **Annual Failover and Failback Exercise**. The corresponding DR Exercise Reports should be submitted within 30 calendar days upon completion and all DR exercises should have no impact to the production environment. |

### G.2.6 Identity, Access and Authentication

| Item    | Specification                                                                                                                                                 |
| ------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| G.2.6.1 | The proposed solution must be able to integrate with GSIS' existing directory services (i.e. MS Active Directory and Azure AD) for authentication.            |
| G.2.6.2 | A service account must be used when integrating with another system. The password for the service account must be stored in the system and must be encrypted. |

### G.2.7 Cloud Monitoring and Reports

| Item    | Specification                                                                                                                                                                                                                                                                                |
| ------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| G.2.7.1 | The proposed solution must have the capability to generate reports on system performance, security incidents, cost metrics and other relevant cloud services indicators.                                                                                                                     |
| G.2.7.2 | The vendor must ensure monitoring tools are in place for real-time visibility of the cloud services performance, security, usage, SLA and other relevant cloud services indicators.                                                                                                          |
| G.2.7.3 | The proposed solution must be able to send alerts through email, SMS or in-app during identified events (e.g. performance degradation, exceeded thresholds, alarms, etc.).                                                                                                                   |
| G.2.7.4 | The proposed solution must have a management dashboard or tool for cloud operations.                                                                                                                                                                                                         |
| G.2.7.5 | The proposed solution must support cloud cost management practices, including Financial Operations (FinOps), to provide visibility into SaaS spending. It must include usage metrics, cost tracking, and benchmarking capabilities to ensure alignment with business objectives and budgets. |

### G.2.8 Network

| Item    | Specification                                                                                                                                                                                                      |
| ------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| G.2.8.1 | The solution must be accessible to GSIS users via broadband or VPN connection.                                                                                                                                     |
| G.2.8.2 | The vendor must consider in their proposal the subscription of network resources needed to connect proposed solutions' Data Center to GSIS Data Center. The GSIS Data Centers for Head Office and DR are separate. |

### G.2.9 Quality Assurance Testing

| Item    | Specification                                                                                                                                                                                                                                                                                                                                                                                                         |
| ------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| G.2.9.1 | The vendor must provide a cloud-based UAT environment that mirrors the production system, enabling comprehensive performance testing, including load and stress tests under conditions simulating peak usage.                                                                                                                                                                                                         |
| G.2.9.2 | API performance and integration testing must be part of QAT/UAT, ensuring all cloud-based API endpoints meet security, performance, and load-handling criteria before the system goes live.                                                                                                                                                                                                                           |
| G.2.9.3 | The proposed solution must include an automated testing capability to ensure that new features, patches and updates will be tested swiftly.                                                                                                                                                                                                                                                                           |
| G.2.9.4 | A testing tool must be provided to GSIS, for the duration of the subscription, to facilitate Quality Assurance testing in non-production environments including but not limited to the following features: **Comprehensive, functional, performance and API testing for all functionalities**; **Load and stress testing for the environments that will validate the system performance under peak load conditions**. |

### G.2.10 Security

#### G.2.10.1 Access Control Requirements

1. The proposed solution must allow users to login via secure facility for entry i.e. encrypted via HTTPS, SSH, TLS encapsulated access, user login restriction based on geolocation.
2. The proposed solution must ensure secure authentication by incorporating multi-factor authentication (MFA) for all users.
3. The proposed solution must support Role Based Access Control (RBAC) for Dev/Test/Prod and DR environments, ensuring that user access is strictly controlled based on their role in each environment.
4. MFA must be implemented for accessing the Prod, Non-Prod and DR environments, especially for any elevated privileges or administrative tasks.
5. Access controls must ensure that developers, testers, and administrators only have access to the appropriate environment (e.g., developers may access Dev, testers access Test, while only production admins access Prod).
6. Administrators must be able to assign and manage user accounts based on roles and responsibilities.
7. Access to the system is permitted only after authorized users have been identified and authenticated through the use of unique User IDs/accounts.
8. User IDs are defined according to a uniform naming convention.
9. The proposed solution must support policies to flag dormant accounts for review after a period of inactivity (i.e. 90 days) to comply with GSIS security guidelines. The vendor should also provide an option to notify users before deactivation.
10. Account is suspended/locked after three (3) failed login attempts.
11. **User Administration Facility:**
    - a. With facility to create and delete account;
    - b. With facility to suspend/deactivate and reactivate account;
    - c. With facility for individual account locking and unlocking;
    - d. With facility for massive locking and unlocking of accounts;
    - e. With facility for password reset and password change;
    - f. With facility to set account expiration for temporary accounts;
    - g. With facility to set expiration for temporary role / entitlement assignment;
    - h. With facility to change role/entitlement assignment of users (i.e., additional access, change of access) without creating another account;
    - i. Automatic deactivation of dormant accounts.
12. With Role/Profile Administration Facility to create, update and delete roles.
13. **Password Requirement:**
    - a. Encrypted;
    - b. At least 8 characters long, alphanumeric, with special character, and case sensitive;
    - c. Automatically expires on initial sign-in and prompts user to change password;
    - d. Automatically expires after 60 days and prompts user to change password;
    - e. Password cycle is at least five (5);
    - f. Easy-to-guess passwords are disallowed (e.g., 111111, AAAAAA, QWERTY);
    - g. Passwords are not displayed on the screen when being entered;
    - h. Users are required to input the following information when changing passwords (not applicable for systems using Lightweight Directory Access Protocol): Old Password, New Password, Confirm Password.
14. **System and Application Access Control:**
    - a. Log-in counter is reset to zero (0) upon successful login;
    - b. The proposed solution should support configurable login restrictions, such as limiting concurrent logins for critical roles or specific environments;
    - c. Individual accounts are issued to System and Security Administrators, no generic or technical account is issued to them;
    - d. System has session timeout capability and is able to enforce automatic logout of 30 minutes idle User session;
    - e. Access to modify system parameter is restricted to authorized users;
    - f. Access to create, modify, delete user accounts is restricted to authorized users;
    - g. Password is required for all accounts (i.e., no technical account with no password);
    - h. Built-in administrator account is renamed and/or password has been changed;
    - i. Authentication failure responses do not indicate which part of the authentication data was incorrect (For example, instead of a response of either "Invalid username" or "Invalid password", the response should be "Invalid username and/or password" for either instance);
    - j. At the minimum, the following security administrator reports are available:
      - j.1. User ID or account change history including password reset/change history;
      - j.2. List of active user IDs or accounts including role assignment;
      - j.3. List of deactivated user IDs or accounts including role assignment;
      - j.4. List of deleted User IDs or accounts including role assignment;
      - j.5. List of expired role assignments;
      - j.6. List of expired user IDs or accounts including role assignment;
      - j.7. List of locked user IDs or accounts including role assignment;
      - j.8. User last login history;
      - j.9. List of dormant accounts including role assignment;
      - j.10. Role or Entitlement change history;
      - j.11. Roles and assigned permissions;
      - j.12. Failed login or password retry.
15. User Access Authorization Matrix (Access Control Matrix) should be provided to define and document the levels of access or permissions (i.e. read, write, execute, change, approve, delete) that different users or roles have in various modules and transactions.

#### G.2.10.2 Cryptography Requirements

1. The vendor must ensure encryption of all data in Production, Non-Production and DR environments, with industry-standard protocols such as AES-256 for data at-rest and TLS 1.2 or higher for data in transit.
2. The vendor must implement logical data segregation across Production, Non-Production and Disaster Recovery (DR) environments to prevent cross-environment data leaks.
3. The vendor must implement Data Masking in non-production environments.

#### G.2.10.3 Operational Security and Change Management Requirements

1. Dev/Test/Staging/Prod environments must be logically isolated to prevent accidental data leaks, configuration issues, or unauthorized access to production systems from non-production environments.
2. The vendor must maintain a formal change management process, including documentation and approval workflows for updates in the Dev/Test/Staging/Prod and DR environments.
3. All changes to Production and DR environments must be tested in Test/Staging environment before deployment.
4. Segregation of Duties must be enforced, ensuring that the teams managing Dev, Test/Staging and Prod environments have distinct and limited access privileges.

#### G.2.10.4 System Logging and Monitoring Requirements

1. Logging must be enabled across all environments (Dev / Test / Staging / Prod / DR) focusing on critical events such as configuration changes, access attempts, and security incidents. Production logging must be prioritized and aligned with GSIS compliance standards.
2. Logs must be stored securely, and production logs should be archived for future audits. Separate log retention policies must be established for Dev / Test / Staging and Prod environments to prevent log overflow.
3. With transaction and systems logs with date and time of event/transaction both for application and database.
4. The proposed solution must provide logs related to critical events, including successful or failed operations, user access changes, and high-risk activities. Logs should include source identifiers such as IP addresses and timestamps, where applicable.
5. With logs related to the following **Application Operations:**
   - a. Start-up and shut-down of the system
   - b. Start-up and shut-down of a service
   - c. Application failures
   - d. Configuration changes and parameter changes
   - e. Changes to system security settings and controls
6. With logs related to the following **Application Account Information:**
   - a. Successful and failed application authentication attempts including information such as terminal / workstation ID
   - b. Account changes (e.g., account creation or deletion)
   - c. Role and permission rights changes (e.g., role creation or role change)
   - d. Timestamp when password was changed
7. Server clocks are synchronized with the GSIS Network Time Protocol server.

#### G.2.10.5 Vulnerability Management Requirements

1. Regular vulnerability and penetration testing must be performed across Dev / Test / Staging / Prod and DR environments, ensuring that vulnerabilities are detected and resolved before they affect production systems.
2. A documented vulnerability management process must be followed, including patching vulnerabilities across Dev / Test / Staging / Prod and DR environments.
3. The vendor must implement regular security patches and updates to address vulnerabilities in both the application and operating system.
4. The proposed solution must ensure and provide proof that the system is protected by Open Web Application Security Project (OWASP) top ten vulnerabilities for Dev / Test / Staging / Prod and DR environments.

#### G.2.10.6 Communications Security Requirements

1. Firewall/Advanced Web Application Firewall Policy must be implemented for traffic filtering to block malicious traffic and protection against web-based threats such as SQL injection or cross-site scripting (XSS). Only required ports or services are opened, all other ports are closed.
2. The proposed solution must use valid and up-to-date digital certificates (e.g., SSL/TLS certificates) from a trusted Certificate Authority (CA).
3. All API communications must be secured through API authentication mechanisms such as OAuth 2.0, API keys, or JWT (JSON Web Tokens).
4. The proposed solution must support secure DNS practices, such as DNS over HTTPS (DoH) or DNSSEC, to prevent spoofing.
5. Require remote administration or management to occur over a VPN or within a Zero Trust Architecture framework.
6. The vendor must have an Intrusion Detection System (IDS) and Intrusion Prevention System (IPS) to monitor and block suspicious network activities.
7. The vendor must implement DDoS protection mechanisms to ensure high availability (i.e. rate limiting, traffic filtering, and partnerships with content delivery networks (CDNs)).
8. The proposed solution must support network segmentation to properly segregate Dev / Test / Staging / Prod and DR environments.

#### G.2.10.7 Incident Management Requirements

1. The proposed solution must provide automated monitoring for anomalies, threats and unauthorized activities, with a primary focus on production environment. Alerts and reports must be available for review by GSIS in a timely manner.
2. The vendor must have comprehensive incident response plan, which covers all environments and includes detailed steps for managing breaches, containment, and communication of incidents related to the DR environment.
3. The vendor must provide a 24/7 incident response team, with an incident escalation matrix, to handle system downtimes, data breaches, and other critical cloud-related incidents. All incidents must be logged, and GSIS must receive regular updates until the issue is resolved.
4. In the event of a data breach, proposed solution provider must notify GSIS promptly and provide sufficient information for GSIS to assess the risk and take appropriate action.

#### G.2.10.8

The vendor offer multiple methods for data retrieval, including bulk download options, API access for automated data transfer, and secure file transfer protocols (SFTP). All retrieval methods must maintain data integrity and be accompanied by support from the provider, if required.

#### G.2.10.9

The proposed solution must perform annual compliance audits, including security assessments and vulnerability scans, to ensure continued adherence to GSIS data governance and regulatory compliance requirements. A detailed audit report must be provided to GSIS for review.

#### G.2.10.10

The vendor must implement appropriate security measures to protect user data, prevent unauthorized access, and ensure compliance with relevant data protection regulations.

### G.2.11 Service Level Agreement

| Item     | Specification                                                                                                                                                                                                                                                                                            |
| -------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| G.2.11.1 | The proposed solution must be available 24x7 with a monthly Target Service Availability of **99.9%** for production environment.                                                                                                                                                                         |
| G.2.11.2 | The proposed solution must comply with the following Recovery Time Objective (RTO) and Recovery Point Objective (RPO): **RTO = 12hrs**, **RPO = 1hr**.                                                                                                                                                   |
| G.2.11.3 | The vendor must notify and seek approval from GSIS in advance for regular scheduled maintenance operations (e.g. patches, upgrades, etc.).                                                                                                                                                               |
| G.2.11.4 | The proposed solution must be configured with high availability and automatic failover. In the event of failure on one or more servers, other servers in the cluster must be able to handle the load without interruption in service, no degradation in application performance, and no impact to users. |
| G.2.11.5 | The Vendor must provide 24x7 technical support for the following severity levels:                                                                                                                                                                                                                        |

**Severity Levels:**

| Severity | Description                                                                                                                                   | Target Response Time                                                                                                                              |
| -------- | --------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1        | Loss of service or mission-critical operation                                                                                                 | 15 mins. Support will work 24x7 until the issue is resolved, a reasonable work-around is put in place, or as long as useful progress can be made. |
| 2        | Severe loss of service. Important features are unavailable with no acceptable workaround, but operations can continue in a restricted manner. | 2 hrs                                                                                                                                             |
| 3        | Minor loss of service. The impact is inconvenience, and a workaround is required to restore functionality.                                    | 3 hrs                                                                                                                                             |
| 4        | Request for information, enhancements, or documentation clarification. There is no loss of service.                                           | 8 hrs                                                                                                                                             |

### G.2.12 SaaS and PaaS Requirements

| Item     | Specification                                                                                                                                                                                                                                                                                                                                                                                                      |
| -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| G.2.12.1 | The vendor shall provide all required compute, storage and data transfer (ingress, egress) requirements necessary to support the project. These provisions must be sufficient to fulfill all requirements outlined in the project scope and detailed API and data related information. **Note:** No additional cost shall be charged to GSIS in case of an increase in above requirements during project duration. |

#### G.2.12.2 Audit

| Item       | Specification                                                                                                                                                                                                                                                                                 |
| ---------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| G.2.12.2.1 | The proposed solution must be capable of capturing audit logs, including but not limited to: Operating Systems, Applications, Network, Databases, Successful/Failed Interface Events, Data Exceptions, Product Problems/Failures.                                                             |
| G.2.12.2.2 | The proposed solution must allow configuration of log verbosity (error logs, warning logs, trace logs, debug logs, info logs) depending on usage. Default logging set on a solution may pose operational issue, as such – solution must be able to change/edit/throttle settings of the logs. |
| G.2.12.2.3 | The Database Management System (DBMS) must have an auditing facility for pertinent database events.                                                                                                                                                                                           |

#### G.2.12.3 Scalability

| Item       | Specification                                                                                                                                                                                  |
| ---------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| G.2.12.3.1 | The proposed solution must allow variable configuration or allocation of resources in all environments as needed.                                                                              |
| G.2.12.3.2 | The proposed solution must be able to accommodate and manage enterprise data, ensuring scalability to meet anticipated growth projections.                                                     |
| G.2.12.3.3 | The proposed solution must be able to scale up to support the projected growth with minimal configuration or automatic scaling.                                                                |
| G.2.12.3.4 | The proposed solution must be designed to scale both vertically and horizontally.                                                                                                              |
| G.2.12.3.5 | The proposed solution must support distributed database loads across multiple servers.                                                                                                         |
| G.2.12.3.6 | The proposed solution must support scalable data storage and processing capacity to accommodate anticipated data growth.                                                                       |
| G.2.12.3.7 | The proposed solution must allow auto-scaling, which involves dynamically increasing or decreasing resource capacity in response to workload demands, or based on predefined rules or metrics. |

#### G.2.12.4 Other Requirements

| Item       | Specification                                                                                                                                                                                                                                                           |
| ---------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| G.2.12.4.1 | The Vendor must implement the latest version of the proposed solution at no additional cost in case a new version is released before the sign-off of the Solution Design Document (SDD) or any equivalent document.                                                     |
| G.2.12.4.2 | The proposed solution must have a caching mechanism to improve performance and reduce server/database loads.                                                                                                                                                            |
| G.2.12.4.3 | The proposed solution must have the ability to move or migrate data to a different service provider, supporting exports to various databases (e.g. Oracle, Microsoft SQL Server), or as unencrypted flat files, to ensure operational flexibility and data sovereignty. |
| G.2.12.4.4 | In the event of SaaS/PaaS termination, the Vendor should export the Production Data and have it available for secure download/retrieval by GSIS for 90 days.                                                                                                            |

---

## G.3 SOFTWARE LICENSE REQUIREMENTS

| Item  | Specification                                                                                                                                                                                                      |
| ----- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| G.3.1 | The proposed solution must include all licenses required by the system that will cover the minimum metrics (see below).                                                                                            |
| G.3.2 | All licenses required in the data migration, system configuration and performance optimization must be provided.                                                                                                   |
| G.3.3 | The proposed solution should not include any profit-sharing or revenue-sharing requirements, ensuring that the organization's costs are limited solely to the SaaS subscription, services and user licensing fees. |

**Minimum License Metrics:**

- Number of users for ERP = 600
- Number of users for ERP self-service = 800 _(600 ERP users and 200 Self-Service only)_
- Number of Vendor Master = 30,862
- Number of invoices created per month = 33,000
- Number of users for PR procurement executions per month = 250
- Number of users for PO procurement executions per month = 250
- Number of users for inventory/supply chain execution per month = 100
- Number of users for internal cashier = 150
- Number of records processed per month in accounting rules engine (integration):

**PAS Breakdown:**
| Category | Transactions |
|----------|-------------|
| Premium | 3,000,000 |
| Claims | 700,000 |
| Loans | 200,000 |
| Agency/Direct Payments | 50,000 |
| Other | 7,500,000 |

**GIIS Breakdown:**
| Category | Transactions |
|----------|-------------|
| Premium | 25,000 |
| Claims | 1,700 |
| Billing/Payment | 50,000 |
| Disbursement | 600 |

**Others:**

| System            | Category              | Transactions |
| ----------------- | --------------------- | ------------ |
| LTMS              | Buy/Disbursement      | 100          |
| LTMS              | Sell/Payment          | 100          |
| Real Estate Asset | Number of transaction | 20,000       |
| Human Resources   | Number of transaction | 30,000       |

---

## G.4 SYSTEM INTEGRATION

| Item   | Specification                                                                                                                                                                                                                                              |
| ------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| G.4.1  | The proposed solution must integrate via secure RESTful APIs, supporting JSON and XML data formats, with integration orchestrated through cloud-based services.                                                                                            |
| G.4.2  | The vendor must ensure seamless data migration using cloud-native or equivalent tools that support data integrity and validation.                                                                                                                          |
| G.4.3  | The proposed solution must support seamless integration to the existing GSIS Directory Service/Federated Identity Management (e.g., integration with Active Directory (AD), Lightweight Directory Access Protocol (LDAP), or Entra AD) for authentication. |
| G.4.4  | The proposed solution must have integration capability with Single Sign-On (SSO) protocols (e.g., SAML, OAuth), as applicable.                                                                                                                             |
| G.4.5  | The proposed solution must have integration capability with existing GSIS Security Information and Event Management (SIEM), as applicable.                                                                                                                 |
| G.4.6  | The proposed solution must have integration capability with Data Loss Prevention (DLP) to prevent unauthorized data transfers or access to sensitive information, as applicable.                                                                           |
| G.4.7  | The proposed solution must ensure secure and encrypted connections using modern security protocols such as HTTPS and support secure access models like Zero Trust Architecture. Integration with VPN is optional and may be proposed if deemed necessary.  |
| G.4.8  | The proposed solution must ensure seamless integration with third-party applications, such as GSIS core and non-core systems, payment gateways and other government databases.                                                                             |
| G.4.9  | The proposed solution must be able to consume and/or provide real-time interfaces that are exposed with authentication and authorization in place.                                                                                                         |
| G.4.10 | The proposed solution must be able to consume and/or provide real-time Interfaces that are exposed with Transport-Layer Security (TLS) 1.2, or newer.                                                                                                      |
| G.4.11 | The proposed solution must be able to interface with on-premises and cloud applications through secured API.                                                                                                                                               |
| G.4.12 | The proposed solution must be able to integrate with multiple databases through secured API.                                                                                                                                                               |
| G.4.13 | The proposed solution must be able to integrated with MS O365 email and calendar applications.                                                                                                                                                             |
| G.4.14 | Integration between modules must be facilitated through a standardized API framework.                                                                                                                                                                      |

---

## G.5 VENDOR SUPPORT

| Item  | Specification                                                                                                                                                                          |
| ----- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| G.5.1 | The vendor must ensure 24/7 support and maintenance availability for any issues encountered and scheduled maintenance during the subscription period.                                  |
| G.5.2 | The vendor must define clear incident escalation procedures and provide detailed incident reports after each major incident including root cause analysis (RCA) and remediation steps. |
| G.5.3 | The vendor must provide 24x7 technical support in different mediums (email, phone, online-chat, video call, on-site).                                                                  |
| G.5.4 | The vendor must create a comprehensive data migration strategy that will incorporate data assessment, migration approach, data transformation, validation, and data synchronization.   |

---

## G.6 DATA MIGRATION AND OTHER SERVICES

| Item  | Specification                                                                                                                                                                                                                                                                                                                                                                                                                           |
| ----- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| G.6.1 | The vendor must assess the requirement for successful Data Migration during the inception phase.                                                                                                                                                                                                                                                                                                                                        |
| G.6.2 | The vendor is responsible with spearheading the processes of data gathering, data preparation, data input, and data migration for all varieties of master and transaction data necessary to effectively deploy and activate the proposed solution. It will be GSIS' responsibility to verify and validate all data.                                                                                                                     |
| G.6.3 | The vendor must support in cleansing, validating, transforming and migrating data from existing FI system and feeder systems. (e.g. SAP CD/CML/FIS, GIIS)                                                                                                                                                                                                                                                                               |
| G.6.4 | The vendor is required to create and provide a document that outlines the data elements set for conversion, the agreed-upon source of these elements, the specific FMIS modules they will be integrated into, and a detailed description of the conversion format.                                                                                                                                                                      |
| G.6.5 | The vendor is tasked with carrying out the data migration for pertinent data currently held by GSIS. Additionally, the vendor is required to execute the essential data entry for all modules in cases where data is not available in a digital format, prior to the system's final commissioning and acceptance. This will be done with GSIS' approval. All data must be validated by GSIS upon completion of data migration.          |
| G.6.6 | The vendor together with the GSIS Data Migration Team must collaborate to map key data fields, create data transformation rules and assign unique reference number of all transactions.                                                                                                                                                                                                                                                 |
| G.6.7 | The vendor is obligated to provide a solution that adheres to all necessary controls in accordance with the Data Privacy Act. They must also comprehensively specify all data types that will be processed or stored and are subject to data protection. The vendor must outline the protective measures implemented to safeguard data as mandated by Philippine legislation on Data Privacy (RA 10173 - The Data Privacy Act of 2012). |
| G.6.8 | The proposed solution must have a facility to migrate all AP/AR open items, active asset inventory, budget current and previous year, migrate FS beginning balance and last 3 years for comparison purposes, procurement and other data and financial information.                                                                                                                                                                      |
| G.6.9 | The proposed solution must have a facility to migrate asset master, vendor master, customer master, material master and other master data.                                                                                                                                                                                                                                                                                              |

---

## G.7 MANPOWER REQUIREMENTS

### G.7.1 Required Personnel

**On-site during entire project implementation:**

- Project Manager
- Technical Writer

**On-site during Milestones 3 and 4:**

- Senior Solutions Architect
- Financial (FI) Consultant per module
- Senior Business Analyst

**On-site during Milestones 4 and 5:**

- Lead Technical Support
- Training and Documentation Manager
- Technical Trainer

**On-site on a per need basis during the project implementation:**

- Senior Solutions Architect
- Delivery Manager
- Infrastructure Manager / Cloud Administrator
- Financial (FI) Consultant per module
- Senior Business Analyst
- Junior Business Analyst
- Senior Software Engineer
- Junior Software Engineer
- Data Conversion Manager
- Quality Assurance Manager
- Lead QA
- QA Tester
- Lead Technical Support
- Training and Documentation Manager
- Technical Trainer

### G.7.2 Dedicated Project Team

The winning bidder must have a dedicated project team and should be exclusive to the project during the implementation. Replacement of any personnel is not allowed without prior approval from the GSIS Project Team. Vendor shall ensure that the replacement personnel shall have equal or better qualification based on the requirement stated in the TOR. GSIS reserves the right to review, interview and change personnel assignment.

### G.7.3 Project Manager

Responsible for managing the entire project implementation and managing the team's resources. Ensures that the project milestones are completed on time, within budget, and meets the GSIS requirements.

**Qualifications:**

- Minimum of ten (10) years of relevant experience in project management related to system implementation.
- Minimum of three (3) completed projects related to system implementation as Project Manager.
- With Project Management Certification (e.g., PMP or similar).
- With experience using project management tools (e.g., MS Office, MS Project, Asana, Trello).
- With experience in project implementation using Agile methodology.

### G.7.4 Senior Solutions Architect

Responsible for designing comprehensive, scalable, secure and robust system architectures.

**Qualifications:**

- Minimum of five (5) years of relevant experience as Solution Architect related to software cloud architecture, cloud computing solutions, SOA, systems integration, including API design and management.
- Minimum of two (2) system implementation projects completed related to financial services and/or insurance as Solution Architect.
- Minimum of one (1) certification or training related to solution architect.
- With experience in project implementation using Agile methodology.

### G.7.5 Financial (FI) Consultant per Module

Responsible for ensuring that the configuration and customization of the solution aligns with the business requirements.

**Qualifications:**

- Minimum of seven (7) years of relevant experience in financial services (ERP) systems and/or financial software.
- Minimum of two (2) system implementation projects completed related to financial services and/or to proposed solution as financial Functional Manager.
- Minimum of one (1) certification related to financial services. Each consultant must have FI certification on the proposed solution and at least 1 completed project using the proposed solution and relevant to his/her assigned role.
- With experience in project implementation using Agile methodology.

### G.7.6 Senior Business Analyst

Responsible for ensuring that the configuration and customization of the solution aligns with the business requirements.

**Qualifications:**

- Minimum of five (5) years of relevant experience in financial services (ERP) systems and/or financial software.
- Minimum of two (2) system implementation projects completed related to financial, and/or insurance as financial consultant.
- Minimum of one (1) certification or training related to financial services.
- With experience in project implementation using Agile methodology.

### G.7.7 Junior Business Analyst (if applicable)

Responsible for supporting the Senior Business Analyst.

**Qualifications:**

- Minimum of three (3) years of relevant experience as business analyst and minimum of one (1) years of experience in using the proposed solution.
- Minimum of one (1) system implementation project completed related to financial as Business Analyst.
- Minimum of one (1) certification or training related to financial.
- With experience in project implementation using Agile methodology.

### G.7.8 Senior Software Engineer

Responsible for the customization and additional functionalities not readily available out-of-the-box.

**Qualifications:**

- Minimum of five (5) years of relevant experience in software engineering and minimum of two (2) years of experience in using the proposed solution.
- Minimum of two (2) system implementation project completed related to financial services.
- Minimum of one (1) certification or training related to system implementation.
- Experience with cloud technologies.
- With experience in project implementation using Agile methodology.

### G.7.9 Junior Software Engineer (if applicable)

Responsible for supporting the Senior Software Engineer.

**Qualifications:**

- Minimum of three (3) years of relevant experience in software engineering and minimum of one (1) year of experience in using the proposed solution.
- Minimum of one (1) system implementation project completed related to financial services.
- Minimum of one (1) certification or training related to system implementation.
- Experience with cloud technologies.
- With experience in project implementation using Agile methodology.

### G.7.10 Lead Technical Support

Responsible for providing technical support to GSIS users, troubleshooting and resolving issues.

**Qualifications:**

- Minimum of one (1) system implementation project completed related to proposed solution.
- Minimum of one (1) certification or training related to proposed solution.
- With experience with cloud technologies.
- With experience in project implementation using Agile Methodology.

### G.7.11 Delivery Manager

Responsible for the technical aspects of the implementation.

**Qualifications:**

- Minimum of five (5) years of relevant experience in software engineering.
- Minimum of two (2) system implementation project completed related to financial services, insurance, and/or pension administration.
- Minimum of one (1) certification or training related to system implementation.
- Experience with cloud technologies.
- With experience in project implementation using Agile methodology.

### G.7.12 Data Conversion Manager

Responsible for managing the migration of data from the existing system to the new software.

**Qualifications:**

- Minimum of five (5) years of relevant experience in data migration projects.
- Minimum of two (2) data migration project completed related to financial services, insurance, and/or pension administration.
- Minimum of one (1) certification or training related in data migration.
- Experience with cloud technologies.
- With experience in project implementation using Agile methodology.

### G.7.13 Quality Assurance Manager

Responsible for ensuring the quality of the software being implemented.

**Qualifications:**

- Minimum of five (5) years of relevant experience in quality assurance or software testing.
- Minimum of two (2) system implementation project completed related to financial services as QA Manager.
- Minimum of one (1) certification related to Software Quality.
- Experience with cloud technologies.
- With experience in project implementation using Agile methodology.

### G.7.14 Lead QA Testers

**Responsibilities:**

- Ensuring the design conformance, develop and execute test plan and test cases.
- Conduct both manual and automated testing.
- Identify, document and track defects. Ensure that defects are resolved.
- Provide detail reports and status updates.
- Facilitate User Acceptance Testing (ensure that test cases or scenarios must be specific to GSIS).
- Report to Quality Assurance Manager.

**Qualifications:**

- Minimum of five (5) years of relevant experience in quality assurance or software testing.
- Minimum of two (2) system implementation project completed related to financial services and/or insurance as QA Lead tester.
- Minimum of one (1) certification related to Software Tester.
- Experience with cloud technologies.
- With experience in project implementation using Agile methodology.

### G.7.15 QA Testers (minimum of 5)

**Qualifications:**

- Minimum of two (2) years of relevant experience in quality assurance or software testing.
- Minimum of one (1) system implementation project completed related to financial services and/or insurance as QA Lead tester.
- Minimum of one (1) certification and/or training related to Software Tester.
- Experience with cloud technologies.
- With experience in project implementation using Agile methodology.

### G.7.16 Infrastructure Manager / Cloud Administrator (minimum of 3)

**Qualifications:**

- Minimum of five (5) years of relevant experience in cloud computing, ERP system administration or IT infrastructure management.
- Minimum of one (1) certification related to cloud infrastructure.
- Proficiency with cloud platforms ERP applications and strong understanding of database management, networking, and system administration.
- With experience in Cloud Management and Services Security Management and Compliance.

### G.7.17 Training and Documentation Manager

**Qualifications:**

- Minimum of three (3) years of relevant experience as training and documentation manager.
- Minimum of one (1) year exposure to financial services project.
- With knowledge in cloud platforms applications.

### G.7.18 Technical Trainers (minimum of 3)

**Qualifications:**

- Minimum of two (2) years of relevant experience as technical trainer.
- Minimum of one (1) year exposure to financial services projects.
- With knowledge in cloud platforms applications.

### G.7.19 Document Writers (minimum of 4)

**Qualifications:**

- Minimum of three (3) years' experience in project documentation writing.
- Minimum of one (1) training related to technical writing.
- Minimum of one (1) year exposure to financial services projects.
- With experience in project implementation using Agile methodology.
- With knowledge in cloud platforms applications.

---

## G.8 SUPPORT SERVICES REQUIREMENTS

| Item  | Specification                                                                                                                                                              |
| ----- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| G.8.1 | The support services for FMIS must cover the following:                                                                                                                    |
| G.8.2 | Twice a year Tech update on solution to update the GSIS on the latest releases and innovation.                                                                             |
| G.8.3 | Unlimited 24 x 7 helpdesk phone and email technical support for incidents.                                                                                                 |
| G.8.4 | 24 x 7 remote support (even during holidays) with two (2) business hours response time for all critical problems reported and related to the proposed SaaS solution.       |
| G.8.5 | Access to a web-based portal for all product support and service requests, including community groups if there's any.                                                      |
| G.8.6 | Unlimited email support request on How-To develop, performance, coding issues, and other concerns related to the use of the low code development platform (if applicable). |
| G.8.7 | Unlimited access to on-line training materials.                                                                                                                            |
| G.8.8 | Access to SaaS platform patches, bug fixes, security fix and software updates.                                                                                             |
| G.8.9 | Provide pro-active advisories on patches, bug fixes, security updates and capability improvements.                                                                         |

---

## G.9 PROJECT DOCUMENTATION

The vendor must provide and submit the following documents or its equivalent:

### G.9.2 Project Management Plan (PMP)

A document that outlines how a project will be executed, monitored, and controlled. It contains:

- **Introduction:** Scope, Objectives, Environment, Deliverables, Timeline, Assumptions and Constraints, Referenced Documents
- **Resource Management:** Manpower, Roles and Responsibilities, Skill Requirements, Project Team Structure, Equipment/Supplies/Services
- **Communication and Coordination Plan:** Project Directory, Communication Matrix, Guidelines
- **Stakeholder Management:** Key Stakeholders, Engagement Strategies, Expectations
- **Risk Management:** Risk Identification, Risk Assessment, Mitigation Plan
- **Issue Management:** Issue Tracking, Roles in Issue Resolution, Escalation Path
- **Change Management:** Change Control Process, Change Control Board
- **Quality Management:** Quality Standards, Quality Assurance, Acceptance Criteria
- **Test Approach:** Testing Phases, Test Cases and Scenarios, Acceptance Testing, Type of Testing
- **Review and Approval Plan:** Review Milestones, Sign-Off Process
- **Milestone Reviews:** Key Milestones, Criteria for Milestone Completion
- **Work Breakdown Structure (WBS):** Task Breakdown, WBS Dictionary
- **Cost Management:** Supplemental Services, Change Orders
- **Performance Monitoring and Reporting:** Metrics and KPIs, Reporting Frequency, Status Report Format
- **Procurement Management:** Procurement Strategy, Vendor Selection Criteria, Contract Management
- **Compliance and Security Plan:** Compliance Standards, Data Protection, Audit Requirements
- **Training and Knowledge Transfer:** Training Schedule, Training Materials, Knowledge Transfer Plan
- **Project Closure and Transition Plan:** Handover of Deliverables, Documentation Archive, Performance Review, Post-Implementation Support Plan

### Other Required Documents

| Item   | Document                                                                                                                                                                                                                                                                |
| ------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| G.9.3  | Systems Architecture with Architectural Components                                                                                                                                                                                                                      |
| G.9.4  | Inventory of Software and Applications Used                                                                                                                                                                                                                             |
| G.9.5  | Database Manual (if applicable)                                                                                                                                                                                                                                         |
| G.9.6  | Configuration Manual                                                                                                                                                                                                                                                    |
| G.9.7  | Business Requirements Document (BRD) — containing: Current Business Process (AS IS), Proposed Business Process (TO BE), Gap Analysis, Business requirements, Business rules, Report requirements, Technical requirements, Security requirements, Interface requirements |
| G.9.8  | Systems Requirements Document (SRD) — containing: Functional requirements, Non-Functional requirements, Interface requirements                                                                                                                                          |
| G.9.9  | Solution Design Document (SDD)                                                                                                                                                                                                                                          |
| G.9.10 | Installation Manual                                                                                                                                                                                                                                                     |
| G.9.11 | User Manual (soft and hard copies, in English, with screenshots)                                                                                                                                                                                                        |
| G.9.12 | System Architecture Diagram                                                                                                                                                                                                                                             |
| G.9.13 | Detailed description of the solution's configuration options, integration procedures, and logical setup                                                                                                                                                                 |
| G.9.14 | API under System Integration                                                                                                                                                                                                                                            |
| G.9.15 | VAPT remediation report                                                                                                                                                                                                                                                 |
| G.9.16 | Test Plans                                                                                                                                                                                                                                                              |
| G.9.17 | Test Cases / Scenarios                                                                                                                                                                                                                                                  |
| G.9.18 | Test Procedures (including Test Scripts, if applicable)                                                                                                                                                                                                                 |
| G.9.19 | User guide and other materials for walkthrough sessions (including Attendance Sheets)                                                                                                                                                                                   |
| G.9.20 | Defect Tracker (List of Issues encountered)                                                                                                                                                                                                                             |
| G.9.21 | Defect Tracker Closure Report                                                                                                                                                                                                                                           |
| G.9.22 | Test Logs                                                                                                                                                                                                                                                               |
| G.9.23 | Test Summary                                                                                                                                                                                                                                                            |
| G.9.24 | QA/UAT Certificate                                                                                                                                                                                                                                                      |
| G.9.25 | Security Acceptance Certificate                                                                                                                                                                                                                                         |
| G.9.26 | Deployment Plan                                                                                                                                                                                                                                                         |
| G.9.27 | Data Mapping Checklist                                                                                                                                                                                                                                                  |
| G.9.28 | Data Conversion Plan                                                                                                                                                                                                                                                    |
| G.9.29 | Migration Procedure Manual                                                                                                                                                                                                                                              |
| G.9.30 | Training Plan                                                                                                                                                                                                                                                           |
| G.9.31 | Training manuals/materials (including Attendance Sheets)                                                                                                                                                                                                                |
| G.9.32 | System Administration Guide for SaaS Configuration and Management                                                                                                                                                                                                       |
| G.9.33 | End User Experience Certificate                                                                                                                                                                                                                                         |
| G.9.34 | Data Privacy Assessment Review Result Report                                                                                                                                                                                                                            |
| G.9.35 | Certificate of Quality                                                                                                                                                                                                                                                  |
| G.9.36 | Deployment Checklist                                                                                                                                                                                                                                                    |
| G.9.37 | Post Implementation Report                                                                                                                                                                                                                                              |
| G.9.38 | Other Documentation Required: Standard SaaS documentation, Backup/Disaster/Recovery Manual, Contingency Plan/Business Continuity Manual, Operation Manual                                                                                                               |
| G.9.39 | The vendor must be able to provide additional or updated documents when required by the GSIS until the end of the warranty period.                                                                                                                                      |

---

## G.10 TRAINING / TECHNOLOGY TRANSFER

| Item   | Specification                                                                                                                                                                                                                 |
| ------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| G.10.1 | The vendor must provide complete and appropriate training to GSIS personnel (End-users and Technical Teams) for an efficient operation of the system.                                                                         |
| G.10.2 | The vendor must provide appropriate Cloud Administrator training for minimum of two (2) individuals to equip them with the necessary skills and knowledge to successfully implement and administer the proposed solution.     |
| G.10.3 | The vendor must provide appropriate Financial Functional training for minimum of two (2) individuals per module to equip them with the necessary skills and knowledge to successfully configure the proposed solution.        |
| G.10.4 | End-users training for personnel from Controller Group and other functional groups. Training will be conducted onsite preferably by local trainer.                                                                            |
| G.10.5 | The vendor must provide End-user training manuals that will be readily available via knowledge portal or other accessible channel.                                                                                            |
| G.10.6 | In case the required training will not be conducted within the project duration due to unforeseen circumstances, the Vendor is required to provide training vouchers valid for 1 year in compliance to training requirements. |

---

## G.11 OTHER REQUIREMENTS

| Item    | Specification                                                                                                                                                                                                                                                                                         |
| ------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| G.11.1  | The vendor must be of good standing and has satisfactory performance with respect to its latest completed project with GSIS.                                                                                                                                                                          |
| G.11.2  | The cloud service provider Manufacturer/Principal shall demonstrate a proven track record as a globally recognized leader in the cloud computing industry.                                                                                                                                            |
| G.11.3  | The GSIS reserves the right to request documentation or references substantiating the provider's standing as a top-performing solution in the global market.                                                                                                                                          |
| G.11.4  | All proposed software modules must be provided by a single principal. Data sheet of the solutions must be submitted.                                                                                                                                                                                  |
| G.11.5  | The vendor must be a distributor, reseller or partner authorized by the Principal.                                                                                                                                                                                                                    |
| G.11.6  | The proposed solution must be hosted in a Hyperscaler and must have: SOC2 attestation report, ISO/IEC 27017:2022, and ISO/IEC 27018 certifications across all environments (Dev, Test, Prod). Certification must be submitted annually.                                                               |
| G.11.7  | The proposed solution must ensure compliance with Data Privacy Act of 2012 and DICT's Philippine Government Cloud First Policy.                                                                                                                                                                       |
| G.11.8  | The proposed solution must provide contractual guarantees that GSIS retains full ownership of all data, with the right to access, modify, and retrieve data at any time. The system must also support GSIS's ability to export data in common formats (CSV, JSON) for local backup or audit purposes. |
| G.11.9  | The vendor must allow GSIS to conduct periodic security audits or reviews of the SaaS platform.                                                                                                                                                                                                       |
| G.11.10 | The vendor must ensure data retention upon subscription termination for minimum 90 days. GSIS must be able to retrieve data during this period without additional charges.                                                                                                                            |
| G.11.11 | At the end of the 90-day data retention period, all user data must be permanently deleted from the cloud provider's storage and any associated backups, following industry-standard data sanitation protocols.                                                                                        |
| G.11.12 | If the user renews the subscription or opts to transfer data to another service, the vendor must facilitate a seamless transition without data loss.                                                                                                                                                  |
| G.11.13 | Data processing agreements (DPAs) should be in place to outline the responsibilities for data protection, security, and compliance with privacy laws.                                                                                                                                                 |
| G.11.14 | Privacy Impact Assessments (PIAs) should be conducted to ensure that privacy risks are identified and mitigated early in the project lifecycle.                                                                                                                                                       |
| G.11.15 | The vendor shall ensure that a business or application representative of the principal is included on the project steering committee.                                                                                                                                                                 |

---

## G.12 EXISTING SYSTEMS/HARDWARE/SOFTWARE

N/A

---

## G.13 DRAWINGS, PLANS OR OTHER NECESSARY REQUIREMENTS

N/A

---

## G.14 PROOF-OF-CONCEPT

| Item   | Specification                                                                                                                                                                                                                                                              |
| ------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| G.14.1 | The Vendor must conduct a proof-of-concept, to be done within five (5) calendar days that will start at a date agreed upon by the vendor and GSIS.                                                                                                                         |
| G.14.2 | The vendor must configure their proposed solution and show the following functionalities onsite: Core Financial functionalities, Procurement functionalities, Integrations/Interface/Data Transformation/Posting, Report Customization, Configuration and access controls. |

---

## B. RESPONSIBILITIES OF THE END-USER UNIT

The End-User Unit shall:

- Grant the vendor's authorized representative access to its premises, equipment and facilities located therein to perform its obligations, provided that such representative shall be accompanied by the duly assigned GSIS personnel;
- Monitor progress and status of the project;
- Execute Change Management Request (if applicable);
- Act as custodian of submitted project documents;
- Provide project requirements needed on GSIS side (e.g. Workspace, LAN connection, logistics, coordination, approvals);
- Issue Certificate of Acceptance; and,
- Process the project payment.

---

## C. NON-DISCLOSURE AGREEMENT

The vendor/supplier shall protect Confidential Information about the GSIS, and to use it only for purposes of complying with its tasks and obligations under the Official Bid Document/Contract/Purchase Order. It shall not disclose any Confidential Information about the GSIS project or procurement to a third party without the consent of the GSIS.
