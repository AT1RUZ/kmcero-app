import ExpoModulesCore
import Security
import CryptoKit
import CommonCrypto

/**
 * Keychain EC P-256 para app-key / PoP (guía 04 §5.13).
 * Bootstrap HMAC: Info.plist `KmceroBootstrapHmac` (inyectado en EAS vía plugin) o XOR 0x23.
 * computeBootstrapMac / computeLegacyAppHmacHex no exponen el secreto a JS.
 * pbkdf2HmacSha256: PBKDF2 sync (CommonCrypto) para ALTCHA PoW.
 *
 * Nota: getSigningCertSha256Hex en iOS es stub (bundleId); fingerprint real queda fuera de alcance.
 */
public class KmceroKeystoreModule: Module {
  private let tag = "cu.cupet.isp.kmcero.pop.v1".data(using: .utf8)!
  private let p256SpkiHeader = Data([
    0x30, 0x59, 0x30, 0x13, 0x06, 0x07, 0x2a, 0x86, 0x48, 0xce, 0x3d, 0x02, 0x01,
    0x06, 0x08, 0x2a, 0x86, 0x48, 0xce, 0x3d, 0x03, 0x01, 0x07, 0x03, 0x42, 0x00
  ])
  private let obfuscationXor: UInt8 = 0x23
  /// Vacío en repo; regenerable por plugin. Preferir Info.plist / EAS.
  private let bootstrapHmacObfuscated: [UInt8] = []

  public func definition() -> ModuleDefinition {
    Name("KmceroKeystore")

    /// `attestationChallenge` se ignora en iOS (Key Attestation Android es el camino Cuba).
    /// Se acepta para paridad de bridge con el módulo Android.
    AsyncFunction("ensureSigningKey") { (_attestationChallenge: String?) -> [String: String] in
      let privKey = try self.loadOrCreateKey()
      guard let pubKey = SecKeyCopyPublicKey(privKey),
            let rawPub = SecKeyCopyExternalRepresentation(pubKey, nil) as Data? else {
        throw NSError(domain: "KmceroKeystore", code: 1, userInfo: [
          NSLocalizedDescriptionKey: "No se pudo exportar la clave pública"
        ])
      }
      var spki = self.p256SpkiHeader
      spki.append(rawPub)
      let digest = Data(SHA256.hash(data: spki))
      return [
        "publicKeySpkiB64Url": self.b64Url(spki),
        "jkt": self.b64Url(digest)
      ]
    }

    /// iOS no emite Android Key Attestation; el caller debe fallar claro (sin fingir cadena).
    AsyncFunction("getAttestationChain") { () -> [String] in
      throw NSError(domain: "KmceroKeystore", code: 2, userInfo: [
        NSLocalizedDescriptionKey: "key_attestation_unsupported_platform"
      ])
    }

    AsyncFunction("signBase64Url") { (payload: Data) -> String in
      let privKey = try self.loadOrCreateKey()
      var error: Unmanaged<CFError>?
      guard let sig = SecKeyCreateSignature(
        privKey,
        .ecdsaSignatureMessageX962SHA256,
        payload as CFData,
        &error
      ) as Data? else {
        throw error!.takeRetainedValue() as Error
      }
      return self.b64Url(sig)
    }

    AsyncFunction("getSigningCertSha256Hex") { () -> String in
      return Bundle.main.bundleIdentifier ?? "cu.cupet.isp.kmcerocliente"
    }

    Function("pickBootstrapKid") { (serverKids: [String]) -> String in
      return self.pickKid(serverKids)
    }

    AsyncFunction("computeBootstrapMac") { (kid: String, bootstrapCanonical: String) -> [String: String] in
      let secret = try self.requireBootstrapSecret()
      let mac = self.hmacSha256(key: secret, message: bootstrapCanonical)
      let resolvedKid = kid.isEmpty ? self.pickKid([]) : kid
      return ["kid": resolvedKid, "mac": self.b64Url(mac)]
    }

    AsyncFunction("computeLegacyAppHmacHex") { (message: String) -> String in
      let secret = try self.requireBootstrapSecret()
      let mac = self.hmacSha256(key: secret, message: message)
      return mac.map { String(format: "%02x", $0) }.joined()
    }

    Function("hasBootstrapHmacSecret") { () -> Bool in
      return !(self.resolveBootstrapSecret()?.isEmpty ?? true)
    }

    /// PBKDF2-HMAC-SHA256 síncrono (JSI) para ALTCHA PoW. Password/salt binarios.
    Function("pbkdf2HmacSha256") { (password: Data, salt: Data, iterations: Int, keyLength: Int) -> Data in
      if iterations < 1 {
        throw NSError(domain: "KmceroKeystore", code: 3, userInfo: [
          NSLocalizedDescriptionKey: "pbkdf2_invalid_iterations"
        ])
      }
      if keyLength < 1 {
        throw NSError(domain: "KmceroKeystore", code: 4, userInfo: [
          NSLocalizedDescriptionKey: "pbkdf2_invalid_key_length"
        ])
      }
      return try self.pbkdf2HmacSha256(password: password, salt: salt, iterations: iterations, keyLength: keyLength)
    }

    Function("hasPbkdf2HmacSha256") { () -> Bool in
      return true
    }
  }

  private func pickKid(_ serverKids: [String]) -> String {
    let preferred = (
      Bundle.main.object(forInfoDictionaryKey: "KmceroBootstrapKid") as? String
    )?.trimmingCharacters(in: .whitespacesAndNewlines)
    let kid = (preferred?.isEmpty == false) ? preferred! : "legacy"
    if serverKids.isEmpty { return kid }
    if serverKids.contains(kid) { return kid }
    return serverKids[0]
  }

  private func resolveBootstrapSecret() -> String? {
    if let fromPlist = Bundle.main.object(forInfoDictionaryKey: "KmceroBootstrapHmac") as? String {
      let trimmed = fromPlist.trimmingCharacters(in: .whitespacesAndNewlines)
      if !trimmed.isEmpty { return trimmed }
    }
    if bootstrapHmacObfuscated.isEmpty { return nil }
    let decoded = bootstrapHmacObfuscated.map { $0 ^ obfuscationXor }
    return String(bytes: decoded, encoding: .utf8)?
      .trimmingCharacters(in: .whitespacesAndNewlines)
  }

  private func requireBootstrapSecret() throws -> String {
    guard let secret = resolveBootstrapSecret(), !secret.isEmpty else {
      throw NSError(domain: "KmceroKeystore", code: 2, userInfo: [
        NSLocalizedDescriptionKey:
          "KMCERO_BOOTSTRAP_HMAC no configurado en Info.plist nativo. " +
          "Inyéctalo en EAS Secrets / env de build (sin prefijo EXPO_PUBLIC)."
      ])
    }
    return secret
  }

  private func hmacSha256(key: String, message: String) -> Data {
    let keyData = Data(key.utf8)
    let messageData = Data(message.utf8)
    var result = Data(count: Int(CC_SHA256_DIGEST_LENGTH))
    result.withUnsafeMutableBytes { resultPtr in
      keyData.withUnsafeBytes { keyPtr in
        messageData.withUnsafeBytes { msgPtr in
          CCHmac(
            CCHmacAlgorithm(kCCHmacAlgSHA256),
            keyPtr.baseAddress,
            keyData.count,
            msgPtr.baseAddress,
            messageData.count,
            resultPtr.baseAddress
          )
        }
      }
    }
    return result
  }

  private func pbkdf2HmacSha256(password: Data, salt: Data, iterations: Int, keyLength: Int) throws -> Data {
    var derived = Data(count: keyLength)
    let status: Int32 = derived.withUnsafeMutableBytes { derivedPtr in
      password.withUnsafeBytes { passwordPtr in
        salt.withUnsafeBytes { saltPtr in
          CCKeyDerivationPBKDF(
            CCPBKDFAlgorithm(kCCPBKDF2),
            passwordPtr.baseAddress?.assumingMemoryBound(to: Int8.self),
            password.count,
            saltPtr.bindMemory(to: UInt8.self).baseAddress,
            salt.count,
            CCPseudoRandomAlgorithm(kCCPRFHmacAlgSHA256),
            UInt32(iterations),
            derivedPtr.bindMemory(to: UInt8.self).baseAddress,
            keyLength
          )
        }
      }
    }
    if status != kCCSuccess {
      throw NSError(domain: "KmceroKeystore", code: 5, userInfo: [
        NSLocalizedDescriptionKey: "pbkdf2_native_failed_\(status)"
      ])
    }
    return derived
  }

  private func loadOrCreateKey() throws -> SecKey {
    let query: [String: Any] = [
      kSecClass as String: kSecClassKey,
      kSecAttrApplicationTag as String: tag,
      kSecAttrKeyType as String: kSecAttrKeyTypeECSECPrimeRandom,
      kSecReturnRef as String: true
    ]
    var item: CFTypeRef?
    if SecItemCopyMatching(query as CFDictionary, &item) == errSecSuccess, let key = item {
      return (key as! SecKey)
    }
    let attrs: [String: Any] = [
      kSecAttrKeyType as String: kSecAttrKeyTypeECSECPrimeRandom,
      kSecAttrKeySizeInBits as String: 256,
      kSecPrivateKeyAttrs as String: [
        kSecAttrIsPermanent as String: true,
        kSecAttrApplicationTag as String: tag,
        kSecAttrAccessible as String: kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly
      ]
    ]
    var err: Unmanaged<CFError>?
    guard let key = SecKeyCreateRandomKey(attrs as CFDictionary, &err) else {
      throw err!.takeRetainedValue() as Error
    }
    return key
  }

  private func b64Url(_ data: Data) -> String {
    return data.base64EncodedString()
      .replacingOccurrences(of: "+", with: "-")
      .replacingOccurrences(of: "/", with: "_")
      .replacingOccurrences(of: "=", with: "")
  }
}
