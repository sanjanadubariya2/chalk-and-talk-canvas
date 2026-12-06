export declare const CONTRACT_PATH: string;
export interface ContractFixture {
  readonly lang: string;
  readonly body: string;
  readonly invalid: boolean;
}
export declare function extractFixtures(markdown: string): Map<string, ContractFixture>;
export declare function loadContractFixtures(): Map<string, ContractFixture>;
