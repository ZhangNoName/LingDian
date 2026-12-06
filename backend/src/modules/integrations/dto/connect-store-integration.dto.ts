import { IsString, Length, Matches } from 'class-validator';

export class ConnectStoreIntegrationDto {
  @IsString()
  @Length(1, 2048)
  endpoint!: string;

  @IsString()
  @Length(32, 1024)
  @Matches(/^\S(?:[^\r\n]*\S)?$/)
  signing_secret!: string;
}
