package com.rupeeflow.expensetracker.ui

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Add
import androidx.compose.material.icons.filled.ChevronLeft
import androidx.compose.material.icons.filled.ChevronRight
import androidx.compose.material.icons.filled.Delete
import androidx.compose.material.icons.filled.Settings
import androidx.compose.material3.*
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import com.rupeeflow.expensetracker.data.ExpenseEntity
import com.rupeeflow.expensetracker.ui.theme.DeepBlue
import com.rupeeflow.expensetracker.ui.theme.DeepBlueDark
import com.rupeeflow.expensetracker.ui.theme.MagentaAccent
import com.rupeeflow.expensetracker.util.formatINR
import java.time.format.DateTimeFormatter

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun ReportsScreen(
    state: ExpenseUiState,
    snackbarHostState: SnackbarHostState,
    onSelectPeriod: (PeriodTab) -> Unit,
    onShiftPeriod: (Int) -> Unit,
    onAddClick: () -> Unit,
    onEditExpense: (ExpenseEntity) -> Unit,
    onDeleteExpense: (ExpenseEntity) -> Unit,
    onOpenSettings: () -> Unit
) {
    Scaffold(
        snackbarHost = { SnackbarHost(snackbarHostState) },
        topBar = {
            Column(Modifier.background(if (state.darkMode) DeepBlueDark else DeepBlue)) {
                TopAppBar(
                    title = { Text("RupeeFlow", color = Color.White, fontWeight = FontWeight.Bold) },
                    colors = TopAppBarDefaults.topAppBarColors(containerColor = Color.Transparent),
                    actions = {
                        IconButton(onClick = onOpenSettings) {
                            Icon(Icons.Default.Settings, contentDescription = "Settings", tint = Color.White)
                        }
                    }
                )
                TabRow(
                    selectedTabIndex = state.period.ordinal,
                    containerColor = Color.Transparent,
                    contentColor = Color.White
                ) {
                    PeriodTab.entries.forEach { tab ->
                        Tab(
                            selected = state.period == tab,
                            onClick = { onSelectPeriod(tab) },
                            text = { Text(tab.label, color = Color.White) }
                        )
                    }
                }
            }
        },
        floatingActionButton = {
            LargeFloatingActionButton(
                onClick = onAddClick,
                containerColor = MagentaAccent,
                contentColor = Color.White
            ) {
                Icon(Icons.Default.Add, contentDescription = "Add expense", modifier = Modifier.size(32.dp))
            }
        }
    ) { padding ->
        LazyColumn(
            modifier = Modifier
                .fillMaxSize()
                .padding(padding)
                .padding(horizontal = 16.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp),
            contentPadding = PaddingValues(top = 12.dp, bottom = 104.dp)
        ) {
            item {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    IconButton(onClick = { onShiftPeriod(-1) }) {
                        Icon(Icons.Default.ChevronLeft, contentDescription = "Previous period")
                    }
                    Text(state.periodLabel, style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.SemiBold)
                    IconButton(onClick = { onShiftPeriod(1) }) {
                        Icon(Icons.Default.ChevronRight, contentDescription = "Next period")
                    }
                }
            }

            item {
                ElevatedCard(Modifier.fillMaxWidth(), shape = RoundedCornerShape(20.dp)) {
                    Column(Modifier.padding(20.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                        Text("Total spent", style = MaterialTheme.typography.labelLarge)
                        Text(formatINR(state.totalAmount), style = MaterialTheme.typography.displaySmall, fontWeight = FontWeight.Bold)
                        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                            Text("${state.expenseCount} expenses")
                            Text("Avg ${formatINR(state.dailyAverage)}/day")
                        }
                        state.percentChange?.let { pct ->
                            val label = if (pct >= 0) "+${"%.1f".format(pct)}% vs prev" else "${"%.1f".format(pct)}% vs prev"
                            Text(label, color = if (pct > 0) Color(0xFFB91C1C) else Color(0xFF15803D), fontWeight = FontWeight.Medium)
                        }
                    }
                }
            }

            item {
                ElevatedCard(Modifier.fillMaxWidth(), shape = RoundedCornerShape(20.dp)) {
                    Column(Modifier.padding(16.dp)) {
                        Text(
                            if (state.period == PeriodTab.Year) "Monthly spending" else "Daily spending",
                            style = MaterialTheme.typography.titleMedium,
                            fontWeight = FontWeight.SemiBold
                        )
                        Spacer(Modifier.height(12.dp))
                        val bars = state.chartBars
                        val maxVal = (bars.maxOfOrNull { it.amount } ?: 0.0).coerceAtLeast(1.0)
                        val barColor = MaterialTheme.colorScheme.primary
                        Canvas(Modifier.fillMaxWidth().height(140.dp)) {
                            if (bars.isNotEmpty()) {
                                val slot = size.width / bars.size
                                val barW = (slot * 0.65f).coerceAtLeast(4f)
                                bars.forEachIndexed { idx, d ->
                                    val h = ((d.amount / maxVal) * size.height).toFloat()
                                    drawRoundRect(
                                        color = barColor,
                                        topLeft = Offset(idx * slot + (slot - barW) / 2f, size.height - h),
                                        size = Size(barW, h),
                                        cornerRadius = CornerRadius(6f, 6f)
                                    )
                                }
                            }
                        }
                    }
                }
            }

            item {
                ElevatedCard(Modifier.fillMaxWidth(), shape = RoundedCornerShape(20.dp)) {
                    Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                        Text("Where it went", style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.SemiBold)
                        state.categoryBreakdown.forEach { item ->
                            Column {
                                Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                                    Text(item.category.label, fontWeight = FontWeight.Medium)
                                    Text("${formatINR(item.total)} (${(item.percent * 100).toInt()}%)")
                                }
                                Spacer(Modifier.height(4.dp))
                                LinearProgressIndicator(
                                    progress = { item.percent },
                                    modifier = Modifier.fillMaxWidth().height(8.dp).clip(RoundedCornerShape(8.dp)),
                                    color = item.category.color
                                )
                            }
                        }
                    }
                }
            }

            state.groupedExpenses.forEach { (date, list) ->
                item(key = "hdr_$date") {
                    Row(Modifier.fillMaxWidth().padding(top = 6.dp), horizontalArrangement = Arrangement.SpaceBetween) {
                        Text(date.format(DateTimeFormatter.ofPattern("EEE, d MMM")), fontWeight = FontWeight.SemiBold)
                        Text(formatINR(list.sumOf { it.amount }), fontWeight = FontWeight.SemiBold)
                    }
                }
                items(list, key = { it.id }) { expense ->
                    val dismissState = rememberSwipeToDismissBoxState(
                        confirmValueChange = { value ->
                            if (value == SwipeToDismissBoxValue.EndToStart) {
                                onDeleteExpense(expense); true
                            } else false
                        }
                    )
                    SwipeToDismissBox(
                        state = dismissState,
                        enableDismissFromStartToEnd = false,
                        backgroundContent = {
                            Box(
                                Modifier.fillMaxSize().clip(RoundedCornerShape(14.dp)).background(Color(0xFFDC2626)).padding(end = 20.dp),
                                contentAlignment = Alignment.CenterEnd
                            ) {
                                Icon(Icons.Default.Delete, contentDescription = "Delete", tint = Color.White)
                            }
                        }
                    ) {
                        ElevatedCard(
                            modifier = Modifier.fillMaxWidth().clickable { onEditExpense(expense) },
                            shape = RoundedCornerShape(14.dp)
                        ) {
                            Row(
                                Modifier.fillMaxWidth().padding(16.dp),
                                horizontalArrangement = Arrangement.SpaceBetween,
                                verticalAlignment = Alignment.CenterVertically
                            ) {
                                Column {
                                    Text(expense.note.ifBlank { expense.category }, fontWeight = FontWeight.Medium)
                                    Text(expense.category, style = MaterialTheme.typography.bodySmall)
                                }
                                Text(formatINR(expense.amount), fontWeight = FontWeight.Bold)
                            }
                        }
                    }
                }
            }
        }
    }
}
