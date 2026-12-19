package com.rupeeflow.expensetracker

import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.compose.material3.SnackbarDuration
import androidx.compose.material3.SnackbarHostState
import androidx.compose.material3.SnackbarResult
import androidx.compose.runtime.*
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.viewmodel.compose.viewModel
import com.rupeeflow.expensetracker.data.ExpenseDatabase
import com.rupeeflow.expensetracker.data.ExpenseEntity
import com.rupeeflow.expensetracker.ui.*
import com.rupeeflow.expensetracker.ui.theme.RupeeFlowTheme
import kotlinx.coroutines.launch

class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        val dao = ExpenseDatabase.getInstance(applicationContext).expenseDao()

        setContent {
            val vm: ExpenseViewModel = viewModel(factory = ExpenseViewModel.Factory(dao))
            val state by vm.uiState.collectAsStateWithLifecycle()
            val snackbarHostState = remember { SnackbarHostState() }
            val scope = rememberCoroutineScope()

            var showSettings by remember { mutableStateOf(false) }
            var showSheet by remember { mutableStateOf(false) }
            var editingExpense by remember { mutableStateOf<ExpenseEntity?>(null) }

            RupeeFlowTheme(darkTheme = state.darkMode) {
                if (showSettings) {
                    SettingsScreen(
                        expenses = state.allExpenses,
                        darkMode = state.darkMode,
                        onToggleDarkMode = vm::toggleDarkMode,
                        onImportExpenses = vm::importExpenses,
                        onBack = { showSettings = false }
                    )
                } else {
                    ReportsScreen(
                        state = state,
                        snackbarHostState = snackbarHostState,
                        onSelectPeriod = vm::selectPeriod,
                        onShiftPeriod = vm::shiftPeriod,
                        onAddClick = { editingExpense = null; showSheet = true },
                        onEditExpense = { editingExpense = it; showSheet = true },
                        onDeleteExpense = { deleted ->
                            vm.deleteExpense(deleted)
                            scope.launch {
                                val res = snackbarHostState.showSnackbar(
                                    message = "Expense deleted",
                                    actionLabel = "UNDO",
                                    duration = SnackbarDuration.Short
                                )
                                if (res == SnackbarResult.ActionPerformed) vm.restoreExpense(deleted)
                            }
                        },
                        onOpenSettings = { showSettings = true }
                    )
                }

                if (showSheet) {
                    AddExpenseSheet(
                        editing = editingExpense,
                        onDismiss = { showSheet = false },
                        onSave = vm::saveExpense
                    )
                }
            }
        }
    }
}
