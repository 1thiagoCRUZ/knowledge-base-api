import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsIn, IsNotEmpty, IsOptional, IsString } from 'class-validator';
import { PaginationQueryDto } from '../../../../common/dto/pagination.dto';
import {
  DELIVERY_OUTCOMES,
  type DeliveryOutcome,
} from '../webhook-delivery.entity';

export class ListDeliveriesQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({ enum: DELIVERY_OUTCOMES })
  @IsOptional()
  @IsIn(DELIVERY_OUTCOMES)
  outcome?: DeliveryOutcome;

  @ApiPropertyOptional({ description: 'Entregas de uma aula (externalId)' })
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  externalId?: string;
}
