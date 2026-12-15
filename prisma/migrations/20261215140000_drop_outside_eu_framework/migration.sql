-- `DataTransfer` porte les transferts hors UE (20261215130000_data_transfers) : la garantie unique par traitement
-- ne sert plus. Elle se retire ici, après les migrations Cloudflare de la branche missions qui l'écrivent encore.

-- AlterTable
ALTER TABLE "public"."DataProcessing" DROP COLUMN "outsideEuFramework";
