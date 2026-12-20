package com.vinit.financetracker.network

import android.content.Context
import com.vinit.financetracker.BuildConfig
import com.vinit.financetracker.data.OutboxOperation
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import org.json.JSONArray
import org.json.JSONObject
import java.util.concurrent.TimeUnit

data class RemoteAccount(
    val id: String,
    val name: String,
    val slug: String,
    val currentBalance: String
)

data class RemoteRef(
    val id: String,
    val name: String,
    val extra: String? = null
)

data class RemoteOverview(
    val accounts: List<RemoteAccount>,
    val categories: List<RemoteRef>,
    val people: List<RemoteRef>,
    val friends: List<RemoteRef>
)

class SupabaseCompanionClient(context: Context) {
    private val prefs = context.applicationContext.getSharedPreferences("ft_auth_prefs", Context.MODE_PRIVATE)
    private val jsonType = "application/json; charset=utf-8".toMediaType()

    private val http = OkHttpClient.Builder()
        .connectTimeout(15, TimeUnit.SECONDS)
        .readTimeout(20, TimeUnit.SECONDS)
        .build()

    private val baseUrl: String
        get() = (prefs.getString("supabase_url", null)?.takeIf { it.isNotBlank() } ?: BuildConfig.SUPABASE_URL).trimEnd('/')

    private val publishableKey: String
        get() = prefs.getString("supabase_key", null)?.takeIf { it.isNotBlank() } ?: BuildConfig.SUPABASE_PUBLISHABLE_KEY

    fun isConfigured(): Boolean = baseUrl.isNotBlank() && publishableKey.isNotBlank()

    fun isSignedIn(): Boolean = !prefs.getString("access_token", null).isNullOrBlank()

    fun signedInEmail(): String? = prefs.getString("user_email", null)

    fun saveCustomEndpoint(url: String, key: String) {
        prefs.edit().putString("supabase_url", url.trim()).putString("supabase_key", key.trim()).apply()
    }

    fun signOut() {
        prefs.edit().remove("access_token").remove("refresh_token").remove("user_id").remove("user_email").apply()
    }

    fun signIn(email: String, password: String): Result<String> = runCatching {
        require(isConfigured()) { "Supabase URL and publishable key are not configured" }
        val payload = JSONObject()
            .put("email", email.trim())
            .put("password", password)
            .toString()

        val req = Request.Builder()
            .url("$baseUrl/auth/v1/token?grant_type=password")
            .header("apikey", publishableKey)
            .header("Content-Type", "application/json")
            .post(payload.toRequestBody(jsonType))
            .build()

        http.newCall(req).execute().use { res ->
            val body = res.body?.string().orEmpty()
            if (!res.isSuccessful) {
                val msg = runCatching { JSONObject(body).optString("error_description").ifBlank { JSONObject(body).optString("msg") } }.getOrDefault("")
                error(msg.ifBlank { "Sign in failed (${res.code})" })
            }
            val obj = JSONObject(body)
            val access = obj.getString("access_token")
            val refresh = obj.optString("refresh_token", "")
            val userId = obj.optJSONObject("user")?.optString("id", "") ?: ""
            prefs.edit()
                .putString("access_token", access)
                .putString("refresh_token", refresh)
                .putString("user_id", userId)
                .putString("user_email", email.trim())
                .apply()
            email.trim()
        }
    }

    private fun refreshSessionIfNeeded(): Boolean {
        val refresh = prefs.getString("refresh_token", null) ?: return false
        val payload = JSONObject().put("refresh_token", refresh).toString()
        val req = Request.Builder()
            .url("$baseUrl/auth/v1/token?grant_type=refresh_token")
            .header("apikey", publishableKey)
            .header("Content-Type", "application/json")
            .post(payload.toRequestBody(jsonType))
            .build()
        return runCatching {
            http.newCall(req).execute().use { res ->
                if (!res.isSuccessful) return@use false
                val obj = JSONObject(res.body?.string().orEmpty())
                prefs.edit()
                    .putString("access_token", obj.getString("access_token"))
                    .putString("refresh_token", obj.optString("refresh_token", refresh))
                    .apply()
                true
            }
        }.getOrDefault(false)
    }

    private fun authedRequest(path: String, method: String = "GET", jsonBody: String? = null, retryAuth: Boolean = true): Pair<Int, String> {
        val token = prefs.getString("access_token", null) ?: error("Not signed in")
        val builder = Request.Builder()
            .url("$baseUrl$path")
            .header("apikey", publishableKey)
            .header("Authorization", "Bearer $token")
            .header("User-Agent", "FinanceTrackerAndroid/2.0")
            .header("x-ft-client-channel", "android-companion")

        if (method == "POST") {
            builder.header("Content-Type", "application/json")
            builder.header("Prefer", "return=representation")
            builder.post((jsonBody ?: "{}").toRequestBody(jsonType))
        } else {
            builder.get()
        }

        val (code, text) = http.newCall(builder.build()).execute().use { res ->
            res.code to res.body?.string().orEmpty()
        }
        if (code == 401 && retryAuth && refreshSessionIfNeeded()) {
            return authedRequest(path, method, jsonBody, retryAuth = false)
        }
        return code to text
    }

    fun fetchOverview(): Result<RemoteOverview> = runCatching {
        val accountsArr = JSONArray(getRest("/rest/v1/accounts?select=id,name,slug,current_balance&order=created_at.asc"))
        val catsArr = JSONArray(getRest("/rest/v1/categories?select=id,name,kind&order=name.asc"))
        val peopleArr = JSONArray(getRest("/rest/v1/people?select=id,name,relationship&archived_at=is.null&order=name.asc"))
        val friendsArr = JSONArray(getRest("/rest/v1/friends?select=id,name,upi_vpa&is_archived=eq.false&order=name.asc"))

        val accounts = (0 until accountsArr.length()).map { i ->
            val o = accountsArr.getJSONObject(i)
            RemoteAccount(
                id = o.getString("id"),
                name = o.getString("name"),
                slug = o.getString("slug"),
                currentBalance = o.get("current_balance").toString()
            )
        }
        val categories = (0 until catsArr.length()).map { i ->
            val o = catsArr.getJSONObject(i)
            RemoteRef(o.getString("id"), o.getString("name"), o.optString("kind"))
        }
        val people = (0 until peopleArr.length()).map { i ->
            val o = peopleArr.getJSONObject(i)
            RemoteRef(o.getString("id"), o.getString("name"), o.optString("relationship"))
        }
        val friends = (0 until friendsArr.length()).map { i ->
            val o = friendsArr.getJSONObject(i)
            RemoteRef(o.getString("id"), o.getString("name"), o.optString("upi_vpa", "").ifBlank { null })
        }
        RemoteOverview(accounts, categories, people, friends)
    }

    private fun getRest(path: String): String {
        val (code, body) = authedRequest(path)
        if (code !in 200..299) error("REST error ($code): $body")
        return body
    }

    fun executeOutboxOperation(op: OutboxOperation): Result<Unit> = runCatching {
        val rpcPath = when (op.operationType) {
            "POST_TRANSACTION" -> "/rest/v1/rpc/rpc_post_transaction"
            "FRIEND_REPAYMENT" -> "/rest/v1/rpc/rpc_record_friend_repayment"
            "SHARED_EXPENSE" -> "/rest/v1/rpc/rpc_post_shared_expense"
            "RECONCILIATION" -> "/rest/v1/rpc/rpc_complete_reconciliation"
            "SMS_EVENT" -> "/rest/v1/bank_sms_events"
            else -> error("Unknown outbox operation: ${op.operationType}")
        }

        val payload = if (op.operationType == "SMS_EVENT") {
            val uid = prefs.getString("user_id", null) ?: error("Missing user_id")
            JSONObject(op.payloadJson).put("user_id", uid).toString()
        } else {
            op.payloadJson
        }

        val (code, body) = authedRequest(rpcPath, method = "POST", jsonBody = payload)
        // Treat duplicate key (409) on SMS_EVENT as idempotent success
        if (code == 409 && op.operationType == "SMS_EVENT") return@runCatching
        if (code !in 200..299) error("Sync failed ($code): $body")
    }
}
