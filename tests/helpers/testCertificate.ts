import forge from "node-forge";

// Certificado de teste no formato ICP-Brasil ("NOME:CNPJ" no CN), gerado na hora.
export function makeTestPfx(cnpj: string, password: string, validDays = 365): Buffer {
  const keys = forge.pki.rsa.generateKeyPair(2048);
  const cert = forge.pki.createCertificate();
  cert.publicKey = keys.publicKey;
  cert.serialNumber = "01";
  cert.validity.notBefore = new Date(Date.now() - 86_400_000);
  cert.validity.notAfter = new Date(Date.now() + validDays * 86_400_000);
  const attrs = [{ name: "commonName", value: `VILLA COFFEE COMERCIO E EXP LTDA:${cnpj}` }, { name: "countryName", value: "BR" }];
  cert.setSubject(attrs);
  cert.setIssuer([{ name: "commonName", value: "AC TESTE" }, { name: "countryName", value: "BR" }]);
  cert.setExtensions([{ name: "basicConstraints", cA: false }, { name: "keyUsage", digitalSignature: true, nonRepudiation: true }]);
  cert.sign(keys.privateKey, forge.md.sha256.create());
  const p12 = forge.pkcs12.toPkcs12Asn1(keys.privateKey, [cert], password, { algorithm: "3des" });
  return Buffer.from(forge.asn1.toDer(p12).getBytes(), "binary");
}
