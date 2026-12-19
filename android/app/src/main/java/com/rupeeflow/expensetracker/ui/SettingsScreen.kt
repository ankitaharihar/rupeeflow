package com.rupeeflow.expensetracker.ui

import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.layout.*
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material3.*
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import com.rupeeflow.expensetracker.data.ExpenseEntity
import com.rupeeflow.expensetracker.ui.theme.DeepBlue
import com.rupeeflow.expensetracker.ui.theme.DeepBlueDark
import com.rupeeflow.expensetracker.util.formatCsv
import com.rupeeflow.expensetracker.util.parseCsv

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun SettingsScreen(
    expenses: List<ExpenseEntity>,
    darkMode: Boolean,
    onToggleDarkMode: (Boolean) -> Unit,
    onImportExpenses: (List<ExpenseEntity>) -> Unit,
    onBack: () -> Unit
) {
    val context = LocalContext.current

    val exportLauncher = rememberLauncherForActivityResult(
        ActivityResultContracts.CreateDocument("text/csv")
    ) { uri ->
        if (uri != null) {
            context.contentResolver.openOutputStream(uri)?.use { out ->
                out.write(formatCsv(expenses).toByteArray(Charsets.UTF_8))
            }
        }
    }

    val importLauncher = rememberLauncherForActivityResult(
        ActivityResultContracts.OpenDocument()
    ) { uri ->
        if (uri != null) {
            val text = context.contentResolver.openInputStream(uri)?.bufferedReader()?.use { it.readText() }.orEmpty()
            val parsed = parseCsv(text)
            if (parsed.isNotEmpty()) onImportExpenses(parsed)
        }
    }

    Scaffold(
        topBar = {
            TopAppBar(
                title = { Text("Settings", color = Color.White) },
                navigationIcon = {
                    IconButton(onClick = onBack) {
                        Icon(Icons.AutoMirrored.Filled.ArrowBack, contentDescription = "Back", tint = Color.White)
                    }
                },
                colors = TopAppBarDefaults.topAppBarColors(
                    containerColor = if (darkMode) DeepBlueDark else DeepBlue
                )
            )
        }
    ) { padding ->
        Column(
            Modifier.fillMaxSize().padding(padding).padding(16.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp)
        ) {
            ElevatedCard(Modifier.fillMaxWidth()) {
                Row(
                    Modifier.fillMaxWidth().padding(16.dp),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Text("Dark mode", style = MaterialTheme.typography.titleMedium)
                    Switch(checked = darkMode, onCheckedChange = onToggleDarkMode)
                }
            }
            Button(
                onClick = { exportLauncher.launch("rupeeflow-expenses.csv") },
                modifier = Modifier.fillMaxWidth().height(52.dp)
            ) { Text("Export to CSV") }
            OutlinedButton(
                onClick = { importLauncher.launch(arrayOf("text/csv", "text/comma-separated-values", "*/*")) },
                modifier = Modifier.fillMaxWidth().height(52.dp)
            ) { Text("Import from CSV") }
        }
    }
}
