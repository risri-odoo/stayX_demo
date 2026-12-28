import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsNumberString,
  IsOptional,
  IsString,
  IsUUID,
  Length,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import { Type } from 'class-transformer';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export const GUEST_PAYMENT_METHODS = ['charge_to_room', 'pay_at_delivery'] as const;
export type GuestPaymentMethod = (typeof GUEST_PAYMENT_METHODS)[number];

export class GuestOrderItemDto {
  @ApiProperty({ example: 'PANEER_TIKKA', description: "StayX item code (matches the POS item's code when it has one)" })
  @IsString()
  @IsNotEmpty()
  @MaxLength(60)
  code!: string;

  @ApiProperty({ example: 'Paneer Tikka' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(255)
  name!: string;

  @ApiProperty({ minimum: 1, maximum: 50, example: 2 })
  @IsInt()
  @Min(1)
  @Max(50)
  quantity!: number;

  @ApiProperty({
    example: '12.50',
    description: "StayX's server-computed unit price, incl. portion and add-on changes (trusted for this channel)",
  })
  @IsNumberString()
  unitPrice!: string;

  @ApiPropertyOptional({ example: 'Large · Spicy · + Extra cheese · No onions', description: 'Portion, spice, add-ons and guest notes' })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  notes?: string;
}

/** An order from the StayX guest app (machine to machine; role pos_guest_channel). */
export class CreateGuestOrderDto {
  @ApiProperty()
  @IsUUID()
  propertyId!: string;

  @ApiProperty({ description: "StayX ticket transactionId: the idempotency key. Sending it again returns the same order." })
  @IsUUID()
  transactionId!: string;

  @ApiProperty({ example: 'ORD-12345' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(40)
  requestReference!: string;

  @ApiProperty({ example: '101' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(20)
  roomNumber!: string;

  @ApiProperty({ description: 'HAIP reservation the guest app signed the guest in for. Re-checked with HAIP.' })
  @IsUUID()
  reservationId!: string;

  @ApiProperty({ example: 'David P.', description: 'Guest name as HAIP gives it (first name + last initial)' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(120)
  guestName!: string;

  @ApiProperty({ enum: GUEST_PAYMENT_METHODS })
  @IsIn(GUEST_PAYMENT_METHODS)
  paymentMethod!: GuestPaymentMethod;

  @ApiProperty({ example: 'USD' })
  @IsString()
  @Length(3, 3)
  currencyCode!: string;

  @ApiProperty({ example: '25.00', description: "StayX's subtotal; must equal the sum of the lines" })
  @IsNumberString()
  subtotal!: string;

  @ApiPropertyOptional({ example: 'ASAP · Please knock softly' })
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  notes?: string;

  @ApiProperty({ type: [GuestOrderItemDto] })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(100)
  @ValidateNested({ each: true })
  @Type(() => GuestOrderItemDto)
  items!: GuestOrderItemDto[];
}

export class CancelGuestOrderDto {
  @ApiProperty()
  @IsUUID()
  propertyId!: string;
}
