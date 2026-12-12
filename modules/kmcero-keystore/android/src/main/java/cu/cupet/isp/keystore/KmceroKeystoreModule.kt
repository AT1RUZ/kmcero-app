package cu.cupet.isp.keystore

import android.content.pm.PackageManager
import android.os.Build
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import android.util.Base64
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.security.KeyPairGenerator
import java.security.KeyStore
import java.security.MessageDigest
import java.security.Signature
import java.security.spec.ECGenParameterSpec
import javax.crypto.Mac
import javax.crypto.spec.SecretKeySpec

/**
 * Keystore EC P-256 no exportable para app-key / PoP (guía 04 §5.13).
 * - ensureSigningKey / signBase64Url / getSigningCertSha256Hex
 * - getAttestationChain: cadena X.509 Key Attestation (base64url DER)
 * - computeBootstrapMac / computeLegacyAppHmacHex: HMAC en nativo (secreto NO sale a JS)
 * - pbkdf2HmacSha256: PBKDF2 sync para ALTCHA PoW (evita JS puro ~400ms/intento en Hermes)
 *
 * La decisión deny/allow de integridad es solo del servidor; aquí solo se produce la cadena.
 *
 * Secreto bootstrap: BuildConfig (EAS `KMCERO_BOOTSTRAP_HMAC`) o fallback XOR 0x23
 * (mismo patrón que OPAQUE_ALIAS_TRANSPORT_KEY del despachador).
 */
class KmceroKeystoreModule : Module() {
  private val alias = "kmcero_pop_ec_p256_v1"

  /** XOR 0x23 — vacío en repo; el plugin/EAS puede regenerarlo. Preferir BuildConfig. */
  private val bootstrapHmacObfuscated = byteArrayOf()
  private val obfuscationXor: Byte = 0x23

  override fun definition() = ModuleDefinition {
    Name("KmceroKeystore")

    /**
     * Asegura clave EC P-256. Si [attestationChallenge] no está vacío:
     * - clave nueva → setAttestationChallenge(nonce UTF-8)
     * - clave existente sin cadena hardware (len < 2) → migra (borra y recrea; nuevo jkt)
     * - clave ya attestada → reusa (challenge del cert es el de creación; re-attest por nonce
     *   fresco queda para Fase 2 / rotate — Android no re-atesta la misma clave)
     */
    AsyncFunction("ensureSigningKey") { attestationChallenge: String? ->
      val ks = KeyStore.getInstance("AndroidKeyStore").apply { load(null) }
      val challengeBytes = attestationChallenge
        ?.toByteArray(Charsets.UTF_8)
        ?.takeIf { it.isNotEmpty() }

      if (ks.containsAlias(alias) && challengeBytes != null && !hasHardwareAttestationChain(ks)) {
        ks.deleteEntry(alias)
      }

      if (!ks.containsAlias(alias)) {
        generateSigningKey(challengeBytes)
        // Recargar tras create/migración: AndroidKeyStore a veces cachea el alias borrado.
        ks.load(null)
      }

      signingKeyInfo(ks)
    }

    /** Cadena X.509 del alias (hoja → …). Cada cert = base64url(DER), sin padding. */
    AsyncFunction("getAttestationChain") {
      val ks = KeyStore.getInstance("AndroidKeyStore").apply { load(null) }
      if (!ks.containsAlias(alias)) {
        throw IllegalStateException("key_attestation_missing_key")
      }
      val chain = ks.getCertificateChain(alias)
        ?: throw IllegalStateException("key_attestation_chain_unavailable")
      if (chain.isEmpty()) {
        throw IllegalStateException("key_attestation_chain_empty")
      }
      chain.map { cert ->
        Base64.encodeToString(
          cert.encoded,
          Base64.URL_SAFE or Base64.NO_WRAP or Base64.NO_PADDING
        )
      }
    }

    AsyncFunction("signBase64Url") { payload: ByteArray ->
      val ks = KeyStore.getInstance("AndroidKeyStore").apply { load(null) }
      val privateKey = ks.getKey(alias, null) as java.security.PrivateKey
      val sig = Signature.getInstance("SHA256withECDSA").apply {
        initSign(privateKey)
        update(payload)
      }.sign()
      Base64.encodeToString(sig, Base64.URL_SAFE or Base64.NO_WRAP or Base64.NO_PADDING)
    }

    AsyncFunction("getSigningCertSha256Hex") {
      val ctx = appContext.reactContext ?: throw IllegalStateException("Sin contexto")
      val pm = ctx.packageManager
      val pkg = ctx.packageName
      val sigBytes = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
        val info = pm.getPackageInfo(pkg, PackageManager.GET_SIGNING_CERTIFICATES)
        info.signingInfo?.apkContentsSigners?.firstOrNull()?.toByteArray()
      } else {
        @Suppress("DEPRECATION")
        pm.getPackageInfo(pkg, PackageManager.GET_SIGNATURES).signatures?.firstOrNull()?.toByteArray()
      } ?: throw IllegalStateException("No se encontró firma del APK")

      val sha = MessageDigest.getInstance("SHA-256").digest(sigBytes)
      sha.joinToString("") { "%02x".format(it) }
    }

    Function("pickBootstrapKid") { serverKids: List<String> ->
      pickKid(serverKids)
    }

    /** HMAC-SHA256(bootstrapCanonical) → base64url. El secreto no se expone a JS. */
    AsyncFunction("computeBootstrapMac") { kid: String, bootstrapCanonical: String ->
      val secret = requireBootstrapSecret()
      val mac = hmacSha256(secret.toByteArray(Charsets.UTF_8), bootstrapCanonical.toByteArray(Charsets.UTF_8))
      mapOf(
        "kid" to kid.ifBlank { pickKid(emptyList()) },
        "mac" to base64Url(mac),
      )
    }

    /** app-hmac legacy: HMAC-SHA256 hex de `${nonce}.${packageId}.${certSha256}`. */
    AsyncFunction("computeLegacyAppHmacHex") { message: String ->
      val secret = requireBootstrapSecret()
      val mac = hmacSha256(secret.toByteArray(Charsets.UTF_8), message.toByteArray(Charsets.UTF_8))
      mac.joinToString("") { "%02x".format(it) }
    }

    Function("hasBootstrapHmacSecret") {
      resolveBootstrapSecret().isNotBlank()
    }

    /**
     * PBKDF2-HMAC-SHA256 síncrono (JSI) para ALTCHA PoW.
     * Password/salt binarios — no usar PBEKeySpec(char[]) para no corromper bytes.
     */
    Function("pbkdf2HmacSha256") { password: ByteArray, salt: ByteArray, iterations: Int, keyLength: Int ->
      if (iterations < 1) throw IllegalArgumentException("pbkdf2_invalid_iterations")
      if (keyLength < 1) throw IllegalArgumentException("pbkdf2_invalid_key_length")
      derivePbkdf2HmacSha256(password, salt, iterations, keyLength)
    }

    Function("hasPbkdf2HmacSha256") {
      true
    }
  }

  /**
   * Genera el par EC P-256. Si hay challenge, pide Key Attestation (API 24+).
   * No interpreta el veredicto; solo materializa la cadena para el servidor.
   */
  private fun generateSigningKey(attestationChallenge: ByteArray?) {
    val kpg = KeyPairGenerator.getInstance(
      KeyProperties.KEY_ALGORITHM_EC,
      "AndroidKeyStore"
    )
    val builder = KeyGenParameterSpec.Builder(
      alias,
      KeyProperties.PURPOSE_SIGN or KeyProperties.PURPOSE_VERIFY
    )
      .setAlgorithmParameterSpec(ECGenParameterSpec("secp256r1"))
      .setDigests(KeyProperties.DIGEST_SHA256)

    if (attestationChallenge != null && Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) {
      builder.setAttestationChallenge(attestationChallenge)
    }

    try {
      kpg.initialize(builder.build())
      kpg.generateKeyPair()
    } catch (e: Exception) {
      throw IllegalStateException(
        "key_attestation_generate_failed: ${e.message ?: e.javaClass.simpleName}",
        e,
      )
    }
  }

  private fun signingKeyInfo(ks: KeyStore): Map<String, String> {
    val spkiBytes = ks.getCertificate(alias).publicKey.encoded
    val spkiB64Url = Base64.encodeToString(
      spkiBytes,
      Base64.URL_SAFE or Base64.NO_WRAP or Base64.NO_PADDING
    )
    val digest = MessageDigest.getInstance("SHA-256").digest(spkiBytes)
    val jkt = Base64.encodeToString(
      digest,
      Base64.URL_SAFE or Base64.NO_WRAP or Base64.NO_PADDING
    )
    return mapOf("publicKeySpkiB64Url" to spkiB64Url, "jkt" to jkt)
  }

  /** Cadena con intermediarios/raíz de attestation hardware (no solo el cert de usuario). */
  private fun hasHardwareAttestationChain(ks: KeyStore): Boolean {
    val chain = ks.getCertificateChain(alias) ?: return false
    return chain.size >= 2
  }

  private fun pickKid(serverKids: List<String>): String {
    val preferred = BuildConfig.KMCERO_BOOTSTRAP_KID.trim().ifBlank { "legacy" }
    if (serverKids.isEmpty()) return preferred
    if (serverKids.contains(preferred)) return preferred
    return serverKids[0]
  }

  private fun resolveBootstrapSecret(): String {
    val fromBuild = BuildConfig.KMCERO_BOOTSTRAP_HMAC.trim()
    if (fromBuild.isNotEmpty()) return fromBuild
    if (bootstrapHmacObfuscated.isEmpty()) return ""
    val out = ByteArray(bootstrapHmacObfuscated.size)
    for (i in bootstrapHmacObfuscated.indices) {
      out[i] = (bootstrapHmacObfuscated[i].toInt() xor obfuscationXor.toInt()).toByte()
    }
    return String(out, Charsets.UTF_8).trim()
  }

  private fun requireBootstrapSecret(): String {
    val secret = resolveBootstrapSecret()
    if (secret.isEmpty()) {
      throw IllegalStateException(
        "KMCERO_BOOTSTRAP_HMAC no configurado en BuildConfig nativo. " +
          "Inyéctalo en EAS Secrets / env de build (sin prefijo EXPO_PUBLIC).",
      )
    }
    return secret
  }

  private fun hmacSha256(key: ByteArray, message: ByteArray): ByteArray {
    val mac = Mac.getInstance("HmacSHA256")
    mac.init(SecretKeySpec(key, "HmacSHA256"))
    return mac.doFinal(message)
  }

  /** PBKDF2-HMAC-SHA256 bit-compatible con `crypto.pbkdf2Sync(..., 'sha256')` / SubtleCrypto. */
  private fun derivePbkdf2HmacSha256(
    password: ByteArray,
    salt: ByteArray,
    iterations: Int,
    keyLength: Int,
  ): ByteArray {
    val mac = Mac.getInstance("HmacSHA256")
    mac.init(SecretKeySpec(password, "HmacSHA256"))
    val hashLen = 32
    val blocks = (keyLength + hashLen - 1) / hashLen
    val out = ByteArray(blocks * hashLen)
    val saltBlock = ByteArray(salt.size + 4)
    System.arraycopy(salt, 0, saltBlock, 0, salt.size)
    for (block in 1..blocks) {
      saltBlock[salt.size] = (block ushr 24).toByte()
      saltBlock[salt.size + 1] = (block ushr 16).toByte()
      saltBlock[salt.size + 2] = (block ushr 8).toByte()
      saltBlock[salt.size + 3] = block.toByte()
      var u = mac.doFinal(saltBlock)
      val t = u.copyOf()
      for (i in 1 until iterations) {
        u = mac.doFinal(u)
        for (j in t.indices) {
          t[j] = (t[j].toInt() xor u[j].toInt()).toByte()
        }
      }
      System.arraycopy(t, 0, out, (block - 1) * hashLen, hashLen)
    }
    return if (keyLength == out.size) out else out.copyOf(keyLength)
  }

  private fun base64Url(bytes: ByteArray): String =
    Base64.encodeToString(bytes, Base64.URL_SAFE or Base64.NO_WRAP or Base64.NO_PADDING)
}
