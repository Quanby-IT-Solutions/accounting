import { Module } from "@nestjs/common"

import { PurchaseRequestsModule } from "./purchase-requests/purchase-requests.module"
import { RequisitionAndIssueSlipsModule } from "./requisition-and-issue-slips/requisition-and-issue-slips.module"
import { StockCardsModule } from "./stock-cards/stock-cards.module"
import { PropertyCardsModule } from "./property-cards/property-cards.module"
import { InspectionAndAcceptanceReportsModule } from "./inspection-and-acceptance-reports/inspection-and-acceptance-reports.module"
import { InventoryCustodianSlipsModule } from "./inventory-custodian-slips/inventory-custodian-slips.module"
import { PropertyAcknowledgementReceiptsModule } from "./property-acknowledgement-receipts/property-acknowledgement-receipts.module"
import { ReportOfSuppliesAndMaterialsIssuedModule } from "./report-of-supplies-and-materials-issued/report-of-supplies-and-materials-issued.module"
import { WasteMaterialReportsModule } from "./waste-material-reports/waste-material-reports.module"
import { RlsddpReportsModule } from "./rlsddp-reports/rlsddp-reports.module"
import { PropertyTransferReportsModule } from "./property-transfer-reports/property-transfer-reports.module"
import { IirupReportsModule } from "./iirup-reports/iirup-reports.module"
import { PpelcReportsModule } from "./ppelc-reports/ppelc-reports.module"
import { RpcppeReportsModule } from "./rpcppe-reports/rpcppe-reports.module"
import { SpcReportsModule } from "./spc-reports/spc-reports.module"
import { SplcReportsModule } from "./splc-reports/splc-reports.module"
import { RegSpiReportsModule } from "./reg-spi-reports/reg-spi-reports.module"
import { ItrReportsModule } from "./itr-reports/itr-reports.module"
import { RrspReportsModule } from "./rrsp-reports/rrsp-reports.module"
import { RspiReportsModule } from "./rspi-reports/rspi-reports.module"
import { RpcspReportsModule } from "./rpcsp-reports/rpcsp-reports.module"
import { IiruspReportsModule } from "./iirusp-reports/iirusp-reports.module"
import { RlsddspReportsModule } from "./rlsddsp-reports/rlsddsp-reports.module"
import { RpciReportsModule } from "./rpci-reports/rpci-reports.module"

@Module({
	imports: [PurchaseRequestsModule, RequisitionAndIssueSlipsModule, StockCardsModule, PropertyCardsModule, InspectionAndAcceptanceReportsModule, InventoryCustodianSlipsModule, PropertyAcknowledgementReceiptsModule, ReportOfSuppliesAndMaterialsIssuedModule, WasteMaterialReportsModule, RlsddpReportsModule, PropertyTransferReportsModule, IirupReportsModule, PpelcReportsModule, RpcppeReportsModule, SpcReportsModule, SplcReportsModule, RegSpiReportsModule, ItrReportsModule, RrspReportsModule, RspiReportsModule, RpcspReportsModule, IiruspReportsModule, RlsddspReportsModule, RpciReportsModule],
})
export class GamDocumentsModule {}
