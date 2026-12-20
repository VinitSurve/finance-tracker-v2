package com.vinit.financetracker

import android.Manifest
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.compose.setContent
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.unit.dp
import androidx.core.content.ContextCompat
import com.vinit.financetracker.data.*
import com.vinit.financetracker.network.RemoteOverview
import com.vinit.financetracker.network.SupabaseCompanionClient
import com.vinit.financetracker.notifications.NotificationHelper
import com.vinit.financetracker.parser.BankSmsParser
import com.vinit.financetracker.parser.SmsDirection
import com.vinit.financetracker.work.ReconciliationScheduler
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import org.json.JSONArray
import org.json.JSONObject
import java.math.BigDecimal
import java.util.UUID

class MainActivity : ComponentActivity() {

    private var initialTab by mutableStateOf(0)
    private var selectedSmsId by mutableStateOf<String?>(null)
    private var sharedRawSms by mutableStateOf<String?>(null)

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        NotificationHelper.ensureChannels(this)
        ReconciliationScheduler.scheduleNext815PmIst(this)
        handleIncomingIntent(intent)

        setContent {
            MaterialTheme {
                CompanionApp(
                    initialTab = initialTab,
                    selectedSmsId = selectedSmsId,
                    sharedRawSms = sharedRawSms,
                    onConsumeSharedSms = { sharedRawSms = null },
                    onClearSelectedSms = { selectedSmsId = null }
                )
            }
        }
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        handleIncomingIntent(intent)
    }

    private fun handleIncomingIntent(intent: Intent?) {
        if (intent == null) return
        if (intent.action == Intent.ACTION_SEND && intent.type == "text/plain") {
            sharedRawSms = intent.getStringExtra(Intent.EXTRA_TEXT)
            initialTab = 3
            return
        }
        when (intent.getStringExtra(NotificationHelper.EXTRA_NAV_TARGET)) {
            "confirm_sms" -> {
                selectedSmsId = intent.getStringExtra(NotificationHelper.EXTRA_SMS_ID)
                initialTab = 1
            }
            "reconcile" -> {
                initialTab = 2
            }
        }
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun CompanionApp(
    initialTab: Int,
    selectedSmsId: String?,
    sharedRawSms: String?,
    onConsumeSharedSms: () -> Unit,
    onClearSelectedSms: () -> Unit
) {
    val context = androidx.compose.ui.platform.LocalContext.current
    val scope = rememberCoroutineScope()
    val store = remember { SqlitePendingStore(context) }
    val client = remember { SupabaseCompanionClient(context) }

    var tab by remember(initialTab) { mutableIntStateOf(initialTab) }
    var pendingSms by remember { mutableStateOf(store.getPendingSms()) }
    var outbox by remember { mutableStateOf(store.getPendingOutbox()) }
    var signedIn by remember { mutableStateOf(client.isSignedIn()) }
    var overview by remember { mutableStateOf<RemoteOverview?>(null) }
    var statusBanner by remember { mutableStateOf<String?>(null) }
    var activeSms by remember(selectedSmsId, pendingSms) {
        mutableStateOf(selectedSmsId?.let { id -> pendingSms.find { it.id == id } })
    }

    fun reloadLocal() {
        pendingSms = store.getPendingSms()
        outbox = store.getPendingOutbox()
    }

    fun refreshRemote() {
        if (!client.isSignedIn()) return
        scope.launch {
            val res = withContext(Dispatchers.IO) { client.fetchOverview() }
            res.onSuccess { overview = it }
                .onFailure { statusBanner = "Offline / sync notice: ${it.message}" }
        }
    }

    fun syncNow() {
        if (!client.isSignedIn()) {
            statusBanner = "Sign in on Overview first to sync queued items."
            return
        }
        ReconciliationScheduler.enqueueSyncWhenConnected(context)
        scope.launch {
            var synced = 0
            val items = store.getPendingOutbox()
            withContext(Dispatchers.IO) {
                for (op in items) {
                    val res = client.executeOutboxOperation(op)
                    if (res.isSuccess) {
                        store.markOutboxSynced(op.id)
                        synced++
                    } else {
                        store.markOutboxAttemptFailed(op.id, res.exceptionOrNull()?.message ?: "Error")
                    }
                }
            }
            reloadLocal()
            refreshRemote()
            statusBanner = if (synced > 0) "Synced $synced operation(s) to Supabase." else "Outbox check complete."
        }
    }

    LaunchedEffect(signedIn) {
        if (signedIn) refreshRemote()
    }

    LaunchedEffect(sharedRawSms) {
        if (!sharedRawSms.isNullOrBlank()) {
            val parsed = BankSmsParser.parse(sharedRawSms, "SHARED")
            if (parsed.isEligible) {
                val inserted = store.insertSmsIfUnique(parsed)
                reloadLocal()
                if (inserted != null) {
                    activeSms = inserted
                    tab = 1
                    statusBanner = "Imported shared SMS for confirmation."
                } else {
                    statusBanner = "Duplicate SMS ignored."
                }
            } else {
                statusBanner = "Shared message rejected: ${parsed.rejectionReason}"
            }
            onConsumeSharedSms()
        }
    }

    val permLauncher = rememberLauncherForActivityResult(
        ActivityResultContracts.RequestMultiplePermissions()
    ) { results ->
        val smsOk = results[Manifest.permission.RECEIVE_SMS] == true
        statusBanner = if (smsOk) {
            "SMS permission granted. Eligible bank SMS will trigger local confirmation prompts."
        } else {
            "SMS permission denied. Use the Share/Import SMS fallback tab anytime."
        }
    }

    Scaffold(
        topBar = {
            TopAppBar(
                title = { Text("Finance Tracker 2.0", fontWeight = FontWeight.Bold) },
                actions = {
                    if (outbox.isNotEmpty()) {
                        TextButton(onClick = { syncNow() }) {
                            Text("Sync (${outbox.size})")
                        }
                    }
                }
            )
        },
        bottomBar = {
            NavigationBar {
                NavigationBarItem(
                    selected = tab == 0,
                    onClick = { tab = 0; activeSms = null },
                    icon = { Icon(Icons.Default.AccountBalance, contentDescription = null) },
                    label = { Text("Overview") }
                )
                NavigationBarItem(
                    selected = tab == 1,
                    onClick = { tab = 1 },
                    icon = {
                        BadgedBox(badge = { if (pendingSms.isNotEmpty()) Badge { Text("${pendingSms.size}") } }) {
                            Icon(Icons.Default.Sms, contentDescription = null)
                        }
                    },
                    label = { Text("SMS (${pendingSms.size})") }
                )
                NavigationBarItem(
                    selected = tab == 2,
                    onClick = { tab = 2; activeSms = null },
                    icon = { Icon(Icons.Default.FactCheck, contentDescription = null) },
                    label = { Text("Reconcile") }
                )
                NavigationBarItem(
                    selected = tab == 3,
                    onClick = { tab = 3; activeSms = null },
                    icon = { Icon(Icons.Default.Settings, contentDescription = null) },
                    label = { Text("Import") }
                )
            }
        }
    ) { padding ->
        Column(
            modifier = Modifier
                .padding(padding)
                .fillMaxSize()
                .padding(horizontal = 16.dp)
        ) {
            if (statusBanner != null) {
                Card(
                    colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.secondaryContainer),
                    modifier = Modifier.fillMaxWidth().padding(vertical = 6.dp)
                ) {
                    Row(
                        modifier = Modifier.padding(12.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.SpaceBetween
                    ) {
                        Text(statusBanner!!, modifier = Modifier.weight(1f), style = MaterialTheme.typography.bodySmall)
                        IconButton(onClick = { statusBanner = null }) {
                            Icon(Icons.Default.Close, contentDescription = "Dismiss")
                        }
                    }
                }
            }

            when (tab) {
                0 -> OverviewTab(
                    signedIn = signedIn,
                    client = client,
                    overview = overview,
                    outboxCount = outbox.size,
                    lastReconciled = store.getLastReconciledDate(),
                    onSignedIn = { signedIn = true; syncNow() },
                    onSignedOut = { signedIn = false; overview = null },
                    onGoReconcile = { tab = 2 },
                    onSyncNow = { syncNow() }
                )
                1 -> {
                    val cur = activeSms
                    if (cur != null) {
                        ConfirmSmsScreen(
                            item = cur,
                            overview = overview,
                            onConfirm = { op ->
                                store.enqueueOutbox(op)
                                store.markSmsStatus(cur.id, LocalSmsStatus.CONFIRMED_QUEUED)
                                reloadLocal()
                                activeSms = null
                                onClearSelectedSms()
                                ReconcileOrSync(context, client.isSignedIn(), ::syncNow) {
                                    statusBanner = "Saved locally. Will sync automatically when online."
                                }
                            },
                            onIgnore = {
                                store.markSmsStatus(cur.id, LocalSmsStatus.IGNORED)
                                reloadLocal()
                                activeSms = null
                                onClearSelectedSms()
                            },
                            onBack = { activeSms = null; onClearSelectedSms() }
                        )
                    } else {
                        PendingSmsList(
                            items = pendingSms,
                            onSelect = { activeSms = it }
                        )
                    }
                }
                2 -> ReconciliationTab(
                    overview = overview,
                    lastReconciled = store.getLastReconciledDate(),
                    pendingSmsCount = pendingSms.size,
                    outboxCount = outbox.size,
                    onSubmitReconciliation = { op, quickTxnOp, dateStr ->
                        quickTxnOp?.let { store.enqueueOutbox(it) }
                        store.enqueueOutbox(op)
                        store.setLastReconciledDate(dateStr)
                        reloadLocal()
                        ReconcileOrSync(context, client.isSignedIn(), ::syncNow) {
                            statusBanner = "Reconciliation saved offline and queued for sync."
                        }
                    }
                )
                3 -> ImportAndSettingsTab(
                    context = context,
                    onRequestPermissions = {
                        val perms = mutableListOf(
                            Manifest.permission.RECEIVE_SMS,
                            Manifest.permission.READ_SMS
                        )
                        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                            perms.add(Manifest.permission.POST_NOTIFICATIONS)
                        }
                        permLauncher.launch(perms.toTypedArray())
                    },
                    onParseRawSms = { raw ->
                        val parsed = BankSmsParser.parse(raw, "MANUAL")
                        if (!parsed.isEligible) {
                            statusBanner = "Not queued (${parsed.status}): ${parsed.rejectionReason}"
                        } else {
                            val inserted = store.insertSmsIfUnique(parsed)
                            reloadLocal()
                            if (inserted != null) {
                                NotificationHelper.showSmsConfirmationNotification(context, inserted)
                                activeSms = inserted
                                tab = 1
                            } else {
                                statusBanner = "Duplicate SMS prevented."
                            }
                        }
                    },
                    onTriggerTestReminder = {
                        val today = ReconciliationScheduler.todayIstDate()
                        NotificationHelper.showDailyReconciliationNotification(context, today)
                        statusBanner = "Fired 8:15 PM reconciliation notification."
                    }
                )
            }
        }
    }
}

private fun ReconcileOrSync(
    context: android.content.Context,
    signedIn: Boolean,
    syncNow: () -> Unit,
    onOfflineQueued: () -> Unit
) {
    ReconciliationScheduler.enqueueSyncWhenConnected(context)
    if (signedIn) syncNow() else onOfflineQueued()
}

@Composable
fun OverviewTab(
    signedIn: Boolean,
    client: SupabaseCompanionClient,
    overview: RemoteOverview?,
    outboxCount: Int,
    lastReconciled: String?,
    onSignedIn: () -> Unit,
    onSignedOut: () -> Unit,
    onGoReconcile: () -> Unit,
    onSyncNow: () -> Unit
) {
    val scope = rememberCoroutineScope()
    var email by remember { mutableStateOf("") }
    var password by remember { mutableStateOf("") }
    var authError by remember { mutableStateOf<String?>(null) }
    var loading by remember { mutableStateOf(false) }

    val today = ReconciliationScheduler.todayIstDate()

    LazyColumn(verticalArrangement = Arrangement.spacedBy(12.dp), contentPadding = PaddingValues(vertical = 12.dp)) {
        if (lastReconciled != today) {
            item {
                Card(colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.tertiaryContainer)) {
                    Row(
                        modifier = Modifier.fillMaxWidth().padding(14.dp),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Column(modifier = Modifier.weight(1f)) {
                            Text("Pending Daily Reconciliation", fontWeight = FontWeight.Bold)
                            Text(
                                "Did you make any other payments today ($today)?",
                                style = MaterialTheme.typography.bodySmall
                            )
                        }
                        Button(onClick = onGoReconcile) { Text("Review") }
                    }
                }
            }
        }

        if (!signedIn) {
            item {
                Card(modifier = Modifier.fillMaxWidth()) {
                    Column(modifier = Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                        Text("Sign in to Finance Tracker 2.0", fontWeight = FontWeight.Bold)
                        Text(
                            "Offline SMS capture works anytime. Sign in to sync with Supabase.",
                            style = MaterialTheme.typography.bodySmall
                        )
                        authError?.let { Text(it, color = MaterialTheme.colorScheme.error) }
                        OutlinedTextField(
                            value = email,
                            onValueChange = { email = it },
                            label = { Text("Email") },
                            modifier = Modifier.fillMaxWidth(),
                            singleLine = true
                        )
                        OutlinedTextField(
                            value = password,
                            onValueChange = { password = it },
                            label = { Text("Password") },
                            visualTransformation = PasswordVisualTransformation(),
                            modifier = Modifier.fillMaxWidth(),
                            singleLine = true
                        )
                        Button(
                            onClick = {
                                loading = true
                                authError = null
                                scope.launch {
                                    val res = withContext(Dispatchers.IO) { client.signIn(email, password) }
                                    loading = false
                                    res.onSuccess { onSignedIn() }
                                        .onFailure { authError = it.message }
                                }
                            },
                            enabled = !loading && email.isNotBlank() && password.length >= 6,
                            modifier = Modifier.fillMaxWidth()
                        ) {
                            Text(if (loading) "Signing in..." else "Sign In")
                        }
                    }
                }
            }
        } else {
            item {
                Card(modifier = Modifier.fillMaxWidth()) {
                    Row(
                        modifier = Modifier.fillMaxWidth().padding(16.dp),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Column {
                            Text("Signed in", style = MaterialTheme.typography.labelSmall)
                            Text(client.signedInEmail() ?: "Owner", fontWeight = FontWeight.SemiBold)
                            Text("Pending outbox: $outboxCount", style = MaterialTheme.typography.bodySmall)
                        }
                        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            OutlinedButton(onClick = onSyncNow) { Text("Sync") }
                            TextButton(onClick = { client.signOut(); onSignedOut() }) { Text("Sign Out") }
                        }
                    }
                }
            }

            overview?.let { ov ->
                val combined = ov.accounts.fold(BigDecimal.ZERO) { acc, a ->
                    acc.add(runCatching { BigDecimal(a.currentBalance) }.getOrDefault(BigDecimal.ZERO))
                }
                item {
                    Card(colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.primaryContainer)) {
                        Column(modifier = Modifier.fillMaxWidth().padding(16.dp)) {
                            Text("Combined Liquid Balance", style = MaterialTheme.typography.labelMedium)
                            Text("₹${combined.toPlainString()}", style = MaterialTheme.typography.headlineMedium, fontWeight = FontWeight.Bold)
                            Text("Google Pay / UPI is linked to Bank Account", style = MaterialTheme.typography.bodySmall)
                        }
                    }
                }
                items(ov.accounts) { acc ->
                    Card(modifier = Modifier.fillMaxWidth()) {
                        Row(
                            modifier = Modifier.fillMaxWidth().padding(16.dp),
                            horizontalArrangement = Arrangement.SpaceBetween
                        ) {
                            Text(acc.name, fontWeight = FontWeight.Medium)
                            Text("₹${acc.currentBalance}", fontWeight = FontWeight.Bold)
                        }
                    }
                }
            }
        }
    }
}

@Composable
fun PendingSmsList(items: List<PendingSmsItem>, onSelect: (PendingSmsItem) -> Unit) {
    if (items.isEmpty()) {
        Box(modifier = Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
            Text("No pending bank SMS confirmations.", style = MaterialTheme.typography.bodyMedium)
        }
        return
    }
    LazyColumn(verticalArrangement = Arrangement.spacedBy(10.dp), contentPadding = PaddingValues(vertical = 12.dp)) {
        items(items, key = { it.id }) { item ->
            Card(
                modifier = Modifier.fillMaxWidth().clickable { onSelect(item) }
            ) {
                Column(modifier = Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                    Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                        Text(
                            "${item.direction.name} ₹${item.amount}",
                            fontWeight = FontWeight.Bold,
                            color = if (item.direction == SmsDirection.CREDIT) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.error
                        )
                        Text(item.dateStr ?: "Recent", style = MaterialTheme.typography.labelSmall)
                    }
                    Text(
                        item.merchant ?: item.counterpartyVpa ?: item.bankCode ?: "Bank Transaction",
                        style = MaterialTheme.typography.bodyMedium
                    )
                    Text(
                        "A/c ${item.accountSuffix ?: "----"} · Ref ${item.upiRef?.takeLast(4)?.let { "...$it" } ?: "N/A"}",
                        style = MaterialTheme.typography.labelSmall
                    )
                }
            }
        }
    }
}

@Composable
fun ConfirmSmsScreen(
    item: PendingSmsItem,
    overview: RemoteOverview?,
    onConfirm: (OutboxOperation) -> Unit,
    onIgnore: () -> Unit,
    onBack: () -> Unit
) {
    val isDebit = item.direction == SmsDirection.DEBIT
    val debitCategories = listOf("Food", "Groceries", "Transport", "Shopping", "Bills", "Medical", "Entertainment", "Transfer", "Shared purchase", "Other")
    val funders = listOf("Myself", "Mother", "Father", "Brother", "Friend", "Other")
    val creditTypes = listOf("Income", "Friend repayment", "Family contribution", "Refund", "Internal transfer", "Other")

    val suggestedFriend = remember(item, overview) {
        item.counterpartyVpa?.let { vpa ->
            overview?.friends?.find { it.extra.equals(vpa, ignoreCase = true) }
        }
    }

    var selectedCategory by remember { mutableStateOf(debitCategories.first()) }
    var selectedFunder by remember { mutableStateOf("Myself") }
    var selectedCreditType by remember {
        mutableStateOf(
            when {
                suggestedFriend != null -> "Friend repayment"
                item.isRefundOrReversal -> "Refund"
                else -> "Income"
            }
        )
    }
    var selectedFriendId by remember { mutableStateOf(suggestedFriend?.id ?: overview?.friends?.firstOrNull()?.id ?: "") }
    var customDescription by remember { mutableStateOf("") }

    LazyColumn(verticalArrangement = Arrangement.spacedBy(12.dp), contentPadding = PaddingValues(vertical = 12.dp)) {
        item {
            Row(verticalAlignment = Alignment.CenterVertically) {
                IconButton(onClick = onBack) { Icon(Icons.Default.ArrowBack, contentDescription = "Back") }
                Text("Confirm Transaction", style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.Bold)
            }
        }

        item {
            Card(modifier = Modifier.fillMaxWidth()) {
                Column(modifier = Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                    Text("${item.direction.name} · ₹${item.amount}", style = MaterialTheme.typography.titleLarge, fontWeight = FontWeight.Bold)
                    Text("Date: ${item.dateStr ?: "Today"} ${item.timeStr ?: ""}")
                    Text("Counterparty: ${item.merchant ?: item.counterpartyVpa ?: "Unknown"}")
                    Text("Ref suffix: ${item.upiRef?.takeLast(4)?.let { "...$it" } ?: "N/A"} · Bank: ${item.bankCode ?: "-"}")
                    item.balanceAfter?.let { Text("Reported net balance: ₹$it") }
                }
            }
        }

        if (suggestedFriend != null && !isDebit) {
            item {
                Card(colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.tertiaryContainer)) {
                    Text(
                        "Suggested match: ${suggestedFriend.name} (${item.counterpartyVpa}). Confirm below to allocate repayment.",
                        modifier = Modifier.padding(12.dp),
                        style = MaterialTheme.typography.bodySmall
                    )
                }
            }
        }

        if (isDebit) {
            item {
                Text("Quick Category", fontWeight = FontWeight.SemiBold)
                FlowChipGrid(options = debitCategories, selected = selectedCategory, onSelect = { selectedCategory = it })
            }
            item {
                Text("Who Funded This Payment?", fontWeight = FontWeight.SemiBold)
                FlowChipGrid(options = funders, selected = selectedFunder, onSelect = { selectedFunder = it })
            }
        } else {
            item {
                Text("Classify Incoming Credit", fontWeight = FontWeight.SemiBold)
                FlowChipGrid(options = creditTypes, selected = selectedCreditType, onSelect = { selectedCreditType = it })
            }
            if (selectedCreditType == "Friend repayment" && overview != null && overview.friends.isNotEmpty()) {
                item {
                    Text("Select Friend", fontWeight = FontWeight.SemiBold)
                    FlowChipGrid(
                        options = overview.friends.map { it.name },
                        selected = overview.friends.find { it.id == selectedFriendId }?.name ?: "",
                        onSelect = { name -> selectedFriendId = overview.friends.find { it.name == name }?.id ?: "" }
                    )
                }
            }
        }

        item {
            OutlinedTextField(
                value = customDescription,
                onValueChange = { customDescription = it },
                label = { Text("Description (optional)") },
                modifier = Modifier.fillMaxWidth()
            )
        }

        item {
            Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                OutlinedButton(onClick = onIgnore, modifier = Modifier.weight(1f)) {
                    Text("Ignore SMS")
                }
                Button(
                    onClick = {
                        val bankAcctId = overview?.accounts?.find { it.slug == "bank" }?.id
                            ?: overview?.accounts?.firstOrNull()?.id
                            ?: ""
                        val desc = customDescription.trim().ifEmpty {
                            item.merchant ?: item.counterpartyVpa ?: "UPI ${item.direction.name}"
                        }
                        val idem = "android-sms-${item.dedupeKey}"
                        val occurred = item.occurredAtIso ?: java.time.ZonedDateTime.now(ReconciliationScheduler.IST_ZONE).toOffsetDateTime().toString()

                        val (opType, payload) = if (!isDebit && selectedCreditType == "Friend repayment" && selectedFriendId.isNotBlank()) {
                            "FRIEND_REPAYMENT" to JSONObject()
                                .put("p_friend_id", selectedFriendId)
                                .put("p_account_id", bankAcctId)
                                .put("p_amount", item.amount.toDouble())
                                .put("p_received_at", occurred)
                                .put("p_notes", desc)
                                .put("p_source_type", "ANDROID_SMS")
                                .put("p_idempotency_key", idem)
                                .put("p_actor_source", "ANDROID")
                        } else {
                            val txnType = when {
                                isDebit && selectedFunder in listOf("Mother", "Father", "Brother") -> "FUNDED_PURCHASE"
                                isDebit && selectedCategory == "Transfer" -> "INTERNAL_TRANSFER"
                                isDebit -> "EXPENSE"
                                selectedCreditType == "Refund" -> "REFUND"
                                selectedCreditType == "Family contribution" -> "FUNDED_PURCHASE"
                                selectedCreditType == "Internal transfer" -> "INTERNAL_TRANSFER"
                                else -> "INCOME"
                            }
                            val catId = overview?.categories?.find { it.name.equals(selectedCategory, ignoreCase = true) }?.id
                            val personId = overview?.people?.find { it.name.equals(selectedFunder, ignoreCase = true) }?.id

                            val obj = JSONObject()
                                .put("p_txn_type", txnType)
                                .put("p_amount", item.amount.toDouble())
                                .put("p_account_id", bankAcctId)
                                .put("p_description", desc)
                                .put("p_occurred_at", occurred)
                                .put("p_merchant", item.merchant ?: JSONObject.NULL)
                                .put("p_category_id", catId ?: JSONObject.NULL)
                                .put("p_funded_by_person_id", personId ?: JSONObject.NULL)
                                .put("p_source_type", "ANDROID_SMS")
                                .put("p_idempotency_key", idem)
                                .put("p_actor_source", "ANDROID")
                            if (txnType == "FUNDED_PURCHASE") {
                                obj.put("p_funding_role", if (isDebit) "PURCHASE" else "CONTRIBUTION")
                            }
                            "POST_TRANSACTION" to obj
                        }

                        onConfirm(
                            OutboxOperation(
                                id = UUID.randomUUID().toString(),
                                idempotencyKey = idem,
                                operationType = opType,
                                payloadJson = payload.toString(),
                                relatedSmsId = item.id,
                                status = OutboxStatus.PENDING,
                                attempts = 0,
                                lastError = null,
                                createdAtMs = System.currentTimeMillis()
                            )
                        )
                    },
                    modifier = Modifier.weight(1f)
                ) {
                    Text("Confirm & Save")
                }
            }
        }
    }
}

@Composable
fun FlowChipGrid(options: List<String>, selected: String, onSelect: (String) -> Unit) {
    Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
        options.chunked(3).forEach { row ->
            Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                row.forEach { opt ->
                    FilterChip(
                        selected = opt == selected,
                        onClick = { onSelect(opt) },
                        label = { Text(opt, maxLines = 1) }
                    )
                }
            }
        }
    }
}

@Composable
fun ReconciliationTab(
    overview: RemoteOverview?,
    lastReconciled: String?,
    pendingSmsCount: Int,
    outboxCount: Int,
    onSubmitReconciliation: (OutboxOperation, OutboxOperation?, String) -> Unit
) {
    val today = ReconciliationScheduler.todayIstDate()
    var madeOther by remember { mutableStateOf("NO") }
    var extraChannel by remember { mutableStateOf("Cash / Wallet") }
    var quickAmount by remember { mutableStateOf("") }
    var quickKind by remember { mutableStateOf("EXPENSE") }
    var quickDesc by remember { mutableStateOf("") }
    var cashRepaid by remember { mutableStateOf(false) }
    var familyTransfer by remember { mutableStateOf(false) }
    val actualBalances = remember(overview) {
        mutableStateMapOf<String, String>().apply {
            overview?.accounts?.forEach { put(it.id, it.currentBalance) }
        }
    }

    LazyColumn(verticalArrangement = Arrangement.spacedBy(12.dp), contentPadding = PaddingValues(vertical = 12.dp)) {
        item {
            Text("Daily 8:15 PM Reconciliation ($today)", style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.Bold)
            Text(
                "Last completed: ${lastReconciled ?: "Not yet"} · Pending SMS: $pendingSmsCount · Queued: $outboxCount",
                style = MaterialTheme.typography.bodySmall
            )
        }

        item {
            Text("Did you make any other payments today?", fontWeight = FontWeight.SemiBold)
            FlowChipGrid(listOf("YES", "NO", "NOT_SURE"), madeOther) { madeOther = it }
        }

        if (madeOther == "YES") {
            item {
                Text("Which account?", fontWeight = FontWeight.SemiBold)
                FlowChipGrid(listOf("Cash / Wallet", "Piggy Bank", "Bank / UPI", "Multiple accounts"), extraChannel) { extraChannel = it }
                Spacer(Modifier.height(8.dp))
                FlowChipGrid(listOf("EXPENSE", "INCOME"), quickKind) { quickKind = it }
                OutlinedTextField(
                    value = quickAmount,
                    onValueChange = { quickAmount = it },
                    label = { Text("Quick entry amount (₹)") },
                    modifier = Modifier.fillMaxWidth()
                )
                OutlinedTextField(
                    value = quickDesc,
                    onValueChange = { quickDesc = it },
                    label = { Text("Description") },
                    modifier = Modifier.fillMaxWidth()
                )
            }
        }

        item {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Checkbox(checked = cashRepaid, onCheckedChange = { cashRepaid = it })
                Text("Someone paid me back in cash today")
            }
            Row(verticalAlignment = Alignment.CenterVertically) {
                Checkbox(checked = familyTransfer, onCheckedChange = { familyTransfer = it })
                Text("Gave money to or received from family today")
            }
        }

        overview?.accounts?.forEach { acc ->
            item {
                OutlinedTextField(
                    value = actualBalances[acc.id] ?: acc.currentBalance,
                    onValueChange = { actualBalances[acc.id] = it },
                    label = { Text("${acc.name} actual balance (Ledger ₹${acc.currentBalance})") },
                    modifier = Modifier.fillMaxWidth()
                )
            }
        }

        item {
            Button(
                onClick = {
                    val quickOp = if (madeOther == "YES" && (quickAmount.toDoubleOrNull() ?: 0.0) > 0.0) {
                        val targetSlug = when (extraChannel) {
                            "Cash / Wallet" -> "wallet"
                            "Piggy Bank" -> "piggy_bank"
                            else -> "bank"
                        }
                        val acctId = overview?.accounts?.find { it.slug == targetSlug }?.id
                            ?: overview?.accounts?.firstOrNull()?.id ?: ""
                        val idemQ = "recon-quick-$today-${System.currentTimeMillis()}"
                        OutboxOperation(
                            id = UUID.randomUUID().toString(),
                            idempotencyKey = idemQ,
                            operationType = "POST_TRANSACTION",
                            payloadJson = JSONObject()
                                .put("p_txn_type", quickKind)
                                .put("p_amount", quickAmount.toDouble())
                                .put("p_account_id", acctId)
                                .put("p_description", quickDesc.ifBlank { "8:15 PM Quick $quickKind" })
                                .put("p_source_type", "RECONCILIATION")
                                .put("p_idempotency_key", idemQ)
                                .put("p_actor_source", "ANDROID")
                                .toString(),
                            relatedSmsId = null,
                            status = OutboxStatus.PENDING,
                            attempts = 0,
                            lastError = null,
                            createdAtMs = System.currentTimeMillis()
                        )
                    } else null

                    val itemsArr = JSONArray()
                    overview?.accounts?.forEach { acc ->
                        itemsArr.put(
                            JSONObject()
                                .put("account_id", acc.id)
                                .put("actual_balance", (actualBalances[acc.id] ?: acc.currentBalance).toDoubleOrNull() ?: acc.currentBalance.toDouble())
                        )
                    }
                    val reconPayload = JSONObject()
                        .put("p_reconcile_date", today)
                        .put("p_made_other_payments", madeOther)
                        .put("p_cash_repayment_received", cashRepaid)
                        .put("p_family_transfer_occurred", familyTransfer)
                        .put("p_items", itemsArr)
                        .put("p_source_type", "RECONCILIATION")
                        .put("p_actor_source", "ANDROID")

                    val reconOp = OutboxOperation(
                        id = UUID.randomUUID().toString(),
                        idempotencyKey = "recon-$today-${System.currentTimeMillis()}",
                        operationType = "RECONCILIATION",
                        payloadJson = reconPayload.toString(),
                        relatedSmsId = null,
                        status = OutboxStatus.PENDING,
                        attempts = 0,
                        lastError = null,
                        createdAtMs = System.currentTimeMillis()
                    )
                    onSubmitReconciliation(reconOp, quickOp, today)
                },
                modifier = Modifier.fillMaxWidth()
            ) {
                Text("Mark Day Reconciled")
            }
        }
    }
}

@Composable
fun ImportAndSettingsTab(
    context: android.content.Context,
    onRequestPermissions: () -> Unit,
    onParseRawSms: (String) -> Unit,
    onTriggerTestReminder: () -> Unit
) {
    var pastedSms by remember { mutableStateOf("") }
    val smsGranted = ContextCompat.checkSelfPermission(context, Manifest.permission.RECEIVE_SMS) == PackageManager.PERMISSION_GRANTED
    val notifGranted = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
        ContextCompat.checkSelfPermission(context, Manifest.permission.POST_NOTIFICATIONS) == PackageManager.PERMISSION_GRANTED
    } else true

    LazyColumn(verticalArrangement = Arrangement.spacedBy(12.dp), contentPadding = PaddingValues(vertical = 12.dp)) {
        item {
            Card(modifier = Modifier.fillMaxWidth()) {
                Column(modifier = Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Text("Permissions & SMS Capture", fontWeight = FontWeight.Bold)
                    Text("RECEIVE_SMS: ${if (smsGranted) "Granted" else "Denied (Share/Paste fallback active)"}")
                    Text("POST_NOTIFICATIONS: ${if (notifGranted) "Granted" else "Denied"}")
                    Text(
                        "This app does NOT request default SMS app status. Uses inexact WorkManager reminders for 8:15 PM IST.",
                        style = MaterialTheme.typography.bodySmall
                    )
                    Button(onClick = onRequestPermissions, modifier = Modifier.fillMaxWidth()) {
                        Text("Grant SMS & Notification Permissions")
                    }
                }
            }
        }

        item {
            Card(modifier = Modifier.fillMaxWidth()) {
                Column(modifier = Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Text("Individual SMS Share / Paste Import", fontWeight = FontWeight.Bold)
                    OutlinedTextField(
                        value = pastedSms,
                        onValueChange = { pastedSms = it },
                        label = { Text("Paste a bank SMS message here") },
                        modifier = Modifier.fillMaxWidth(),
                        minLines = 3
                    )
                    Button(
                        onClick = { onParseRawSms(pastedSms); pastedSms = "" },
                        enabled = pastedSms.isNotBlank(),
                        modifier = Modifier.fillMaxWidth()
                    ) {
                        Text("Parse & Queue for Confirmation")
                    }
                }
            }
        }

        item {
            Card(modifier = Modifier.fillMaxWidth()) {
                Column(modifier = Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Text("Synthetic Device Test Helpers (Local Only)", fontWeight = FontWeight.Bold)
                    OutlinedButton(
                        onClick = {
                            onParseRawSms(
                                "Ur A/c SB/XXXXX139 has been debited by Rs 55.00 by Transfer. Net bal is Rs 2533.84. UPI/DR/635305368627/CHIRAG MEDICAL /YESB/001425000000051/UPI. If not you, call 1800225381-JSBL BANK"
                            )
                        },
                        modifier = Modifier.fillMaxWidth()
                    ) {
                        Text("Test Synthetic Format D SMS Notification")
                    }
                    OutlinedButton(onClick = onTriggerTestReminder, modifier = Modifier.fillMaxWidth()) {
                        Text("Test 8:15 PM Reconciliation Notification")
                    }
                }
            }
        }
    }
}
