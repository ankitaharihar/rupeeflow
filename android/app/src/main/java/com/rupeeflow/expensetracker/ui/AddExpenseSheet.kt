package com.rupeeflow.expensetracker.ui

import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import com.rupeeflow.expensetracker.data.ExpenseCategory
import com.rupeeflow.expensetracker.data.ExpenseEntity
import com.rupeeflow.expensetracker.ui.theme.MagentaAccent
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneId

@OptIn(ExperimentalMaterial3Api::class, ExperimentalLayoutApi::class)
@Composable
fun AddExpenseSheet(
    editing: ExpenseEntity?,
    onDismiss: () -> Unit,
    onSave: (ExpenseEntity) -> Unit
) {
    var rawAmount by remember(editing) { mutableStateOf(editing?.amount?.toString().orEmpty()) }
    var selectedCategory by remember(editing) { mutableStateOf(editing?.categoryEnum ?: ExpenseCategory.Food) }
    var note by remember(editing) { mutableStateOf(editing?.note.orEmpty()) }
    var date by remember(editing) { mutableStateOf(editing?.localDate ?: LocalDate.now()) }
    var showDatePicker by remember { mutableStateOf(false) }

    ModalBottomSheet(onDismissRequest = onDismiss) {
        Column(Modifier.fillMaxWidth().padding(horizontal = 20.dp, vertical = 8.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
            Text(if (editing == null) "Add expense" else "Edit expense", style = MaterialTheme.typography.titleLarge, fontWeight = FontWeight.Bold)

            Text(
                text = "₹${rawAmount.ifEmpty { "0" }}",
                style = MaterialTheme.typography.displaySmall,
                fontWeight = FontWeight.Bold
            )

            FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                ExpenseCategory.entries.forEach { cat ->
                    FilterChip(
                        selected = selectedCategory == cat,
                        onClick = { selectedCategory = cat },
                        label = { Text(cat.label) },
                        colors = FilterChipDefaults.filterChipColors(
                            selectedContainerColor = cat.color,
                            selectedLabelColor = Color.White
                        )
                    )
                }
            }

            OutlinedTextField(
                value = note,
                onValueChange = { note = it },
                label = { Text("Note (optional)") },
                modifier = Modifier.fillMaxWidth(),
                singleLine = true
            )

            OutlinedButton(onClick = { showDatePicker = true }, modifier = Modifier.fillMaxWidth()) {
                Text("Date: $date")
            }

            val keys = listOf(listOf("1", "2", "3"), listOf("4", "5", "6"), listOf("7", "8", "9"), listOf(".", "0", "⌫"))
            Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                keys.forEach { row ->
                    Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                        row.forEach { key ->
                            FilledTonalButton(
                                modifier = Modifier.weight(1f).height(50.dp),
                                shape = RoundedCornerShape(12.dp),
                                onClick = {
                                    rawAmount = when (key) {
                                        "⌫" -> rawAmount.dropLast(1)
                                        "." -> if (rawAmount.contains(".")) rawAmount else if (rawAmount.isEmpty()) "0." else "$rawAmount."
                                        else -> rawAmount + key
                                    }
                                }
                            ) {
                                Text(key, style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.SemiBold)
                            }
                        }
                    }
                }
            }

            Button(
                modifier = Modifier.fillMaxWidth().height(54.dp),
                colors = ButtonDefaults.buttonColors(containerColor = MagentaAccent, contentColor = Color.White),
                enabled = (rawAmount.toDoubleOrNull() ?: 0.0) > 0.0,
                onClick = {
                    val amount = rawAmount.toDoubleOrNull() ?: return@Button
                    onSave(
                        ExpenseEntity(
                            id = editing?.id ?: 0L,
                            amount = amount,
                            category = selectedCategory.label,
                            note = note.trim(),
                            dateEpochDay = date.toEpochDay()
                        )
                    )
                    onDismiss()
                }
            ) {
                Text(if (editing == null) "Save expense" else "Save changes", fontWeight = FontWeight.Bold)
            }
            Spacer(Modifier.height(16.dp))
        }
    }

    if (showDatePicker) {
        val pickerState = rememberDatePickerState(
            initialSelectedDateMillis = date.atStartOfDay(ZoneId.systemDefault()).toInstant().toEpochMilli()
        )
        DatePickerDialog(
            onDismissRequest = { showDatePicker = false },
            confirmButton = {
                TextButton(onClick = {
                    pickerState.selectedDateMillis?.let { millis ->
                        date = Instant.ofEpochMilli(millis).atZone(ZoneId.systemDefault()).toLocalDate()
                    }
                    showDatePicker = false
                }) { Text("OK") }
            }
        ) { DatePicker(state = pickerState) }
    }
}
